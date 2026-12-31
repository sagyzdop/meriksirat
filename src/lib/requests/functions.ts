import { createServerFn } from '@tanstack/react-start'
import { UserError } from '@/lib/user-error'
import { buildPageInfo } from '@/lib/pagination'
import {
  CompleteRequestSchema,
  ProposeSwapSchema,
  RejectRequestSchema,
  RequestFiltersSchema,
  RequestIdSchema,
  RespondSwapSchema,
  SlotIdSchema,
  type IncomingSwapOffer,
  type MyRequestsPayload,
  type MyRequestSummary,
  type PaginatedRequestsResponse,
  type RequestPhotographerInfo,
  type RequestSummary,
  type SwapCandidate,
} from './types'

async function requireMemberSession() {
  const [
    { getRequestHeaders },
    { env },
    { resolveSession },
    { db },
    { eq },
    schema,
    { loadUserRolesAndPermissions },
    { hasPermission },
  ] = await Promise.all([
    import('@tanstack/react-start/server'),
    import('cloudflare:workers'),
    import('@/lib/auth/resolve-session'),
    import('@/db'),
    import('drizzle-orm'),
    import('@/db/schema'),
    import('@/lib/roles/server'),
    import('@/lib/roles/permissions'),
  ])

  const headers = getRequestHeaders()
  const session = await resolveSession(headers)
  if (!session?.user) {
    throw new UserError('Please sign in to view photography requests.')
  }

  const database = db(env.meriksirat_d1 as D1Database)
  const member = await database
    .select({
      id: schema.user.id,
      name: schema.user.name,
      firstName: schema.user.firstName,
      lastName: schema.user.lastName,
      telegramUsername: schema.user.telegramUsername,
      telegramChatId: schema.user.telegramChatId,
      role: schema.user.role,
      isMember: schema.user.isMember,
      status: schema.user.status,
      bannedAt: schema.user.bannedAt,
    })
    .from(schema.user)
    .where(eq(schema.user.id, session.user.id))
    .limit(1)
    .then((rows) => rows[0])

  if (!member) {
    throw new UserError('Only club members can access photography requests.')
  }

  const { permissions } = await loadUserRolesAndPermissions(database, member.id)
  const canManageRequests = hasPermission(
    { role: member.role, permissions },
    'canManageRequests'
  )

  if (!member.isMember && !canManageRequests) {
    throw new UserError('Only club members can access photography requests.')
  }

  return {
    userId: member.id,
    member,
    env,
    database,
    schema,
    canManageRequests,
  }
}

async function requireRequestManagerSession() {
  const session = await requireMemberSession()
  if (!session.canManageRequests) {
    throw new UserError(
      'You do not have permission to manage photography requests.'
    )
  }
  return session
}

function formatCustomerHandle(
  customerName: string,
  customerTelegramUsername?: string | null
): string {
  const clean = customerTelegramUsername?.replace(/^@/, '').trim()
  return clean ? `@${clean}` : customerName
}

export const getMyRequestsFn = createServerFn({ method: 'GET' }).handler(
  async (): Promise<MyRequestsPayload> => {
    const { userId, database, schema } = await requireMemberSession()
    const [
      { and, asc, desc, eq, inArray, isNull, ne, sql },
      { formatUserDisplayName },
      cardSync,
      statusMod,
    ] = await Promise.all([
      import('drizzle-orm'),
      import('@/lib/utils'),
      import('./card-sync'),
      import('./status'),
    ])

    const rows = await database
      .select({
        slot: schema.requestPhotographer,
        request: schema.photoRequest,
      })
      .from(schema.requestPhotographer)
      .innerJoin(
        schema.photoRequest,
        eq(schema.requestPhotographer.requestId, schema.photoRequest.id)
      )
      .where(eq(schema.requestPhotographer.photographerUserId, userId))
      .orderBy(
        asc(schema.photoRequest.eventDate),
        desc(schema.requestPhotographer.assignedAt)
      )

    const requestIds = [...new Set(rows.map((r) => r.request.id))]
    const photographersByRequest = new Map<
      number,
      {
        handles: string[]
        userIds: string[]
        photographers: RequestPhotographerInfo[]
      }
    >()
    if (requestIds.length > 0) {
      const photographerRows = await database
        .select({
          requestId: schema.requestPhotographer.requestId,
          userId: schema.requestPhotographer.photographerUserId,
          name: schema.user.name,
          firstName: schema.user.firstName,
          lastName: schema.user.lastName,
          telegramUsername: schema.user.telegramUsername,
          image: schema.user.image,
        })
        .from(schema.requestPhotographer)
        .innerJoin(
          schema.user,
          eq(schema.requestPhotographer.photographerUserId, schema.user.id)
        )
        .where(
          and(
            inArray(schema.requestPhotographer.requestId, requestIds),
            eq(schema.requestPhotographer.status, 'assigned')
          )
        )
        .orderBy(
          asc(schema.requestPhotographer.assignedAt),
          asc(schema.requestPhotographer.id)
        )

      for (const photographerRow of photographerRows) {
        const entry = photographersByRequest.get(photographerRow.requestId) ?? {
          handles: [],
          userIds: [],
          photographers: [],
        }
        const handle = cardSync.formatPhotographerHandle(photographerRow)
        entry.handles.push(handle)
        entry.userIds.push(photographerRow.userId)
        entry.photographers.push({
          userId: photographerRow.userId,
          displayName: formatUserDisplayName(photographerRow),
          handle,
          image: photographerRow.image,
        })
        photographersByRequest.set(photographerRow.requestId, entry)
      }
    }

    const swapTargetIds = [
      ...new Set(
        rows
          .map((r) => r.slot.replacementToUserId)
          .filter((id): id is string => id !== null)
      ),
    ]
    const targetMap = new Map<string, { displayName: string; handle: string }>()
    if (swapTargetIds.length > 0) {
      const targetUsers = await database
        .select({
          id: schema.user.id,
          name: schema.user.name,
          firstName: schema.user.firstName,
          lastName: schema.user.lastName,
          telegramUsername: schema.user.telegramUsername,
        })
        .from(schema.user)
        .where(inArray(schema.user.id, swapTargetIds))

      for (const u of targetUsers) {
        targetMap.set(u.id, {
          displayName: formatUserDisplayName(u),
          handle: cardSync.formatPhotographerHandle(u),
        })
      }
    }

    const active: MyRequestSummary[] = []
    const history: MyRequestSummary[] = []

    for (const { slot, request } of rows) {
      const entry = photographersByRequest.get(request.id) ?? {
        handles: [],
        userIds: [],
        photographers: [],
      }
      const requestStatus = statusMod.derivePhotoRequestStatus({
        cancelledAt: request.cancelledAt,
        completedAt: request.completedAt,
        rejectedAt: request.rejectedAt,
        photographersNeeded: request.photographersNeeded,
        activePhotographerCount: entry.handles.length,
      })
      const displayStatus = statusMod.getMyRequestDisplayStatus(
        slot.status,
        requestStatus
      )
      const effectiveDeadline = slot.deadline ?? request.defaultDeadline
      const targetInfo = slot.replacementToUserId
        ? targetMap.get(slot.replacementToUserId)
        : undefined

      const summary: MyRequestSummary = {
        id: slot.id,
        requestId: request.id,
        status: slot.status,
        requestStatus,
        displayStatus,
        eventName: request.eventName,
        organization: request.organization,
        eventDate: request.eventDate.toISOString(),
        eventTime: request.eventTime,
        location: request.location,
        reward: request.reward,
        effectiveDeadline: effectiveDeadline.toISOString(),
        assignedAt: slot.assignedAt.toISOString(),
        photographersNeeded: request.photographersNeeded,
        photographerHandles: entry.handles,
        photographerUserIds: entry.userIds,
        photographers: entry.photographers,
        customerName: request.customerName,
        customerHandle: formatCustomerHandle(
          request.customerName,
          request.customerTelegramUsername
        ),
        rejectionReason: request.rejectionReason,
        pendingSwapTarget:
          slot.replacementToUserId &&
          targetInfo &&
          statusMod.isRequestOpen(request)
            ? {
                userId: slot.replacementToUserId,
                displayName: targetInfo.displayName,
                handle: targetInfo.handle,
                requestedAt: slot.replacementRequestedAt
                  ? slot.replacementRequestedAt.toISOString()
                  : null,
              }
            : null,
      }

      if (slot.status === 'assigned' && statusMod.isRequestOpen(request)) {
        active.push(summary)
      } else {
        history.push(summary)
      }
    }

    const incomingRows = await database
      .select({
        slot: schema.requestPhotographer,
        request: schema.photoRequest,
        requesterName: schema.user.name,
        requesterFirstName: schema.user.firstName,
        requesterLastName: schema.user.lastName,
        requesterTelegramUsername: schema.user.telegramUsername,
      })
      .from(schema.requestPhotographer)
      .innerJoin(
        schema.photoRequest,
        eq(schema.requestPhotographer.requestId, schema.photoRequest.id)
      )
      .innerJoin(
        schema.user,
        eq(schema.requestPhotographer.photographerUserId, schema.user.id)
      )
      .where(
        and(
          eq(schema.requestPhotographer.replacementToUserId, userId),
          eq(schema.requestPhotographer.status, 'assigned'),
          isNull(schema.photoRequest.cancelledAt),
          isNull(schema.photoRequest.completedAt),
          isNull(schema.photoRequest.rejectedAt)
        )
      )
      .orderBy(desc(schema.requestPhotographer.replacementRequestedAt))

    const incomingSwaps: IncomingSwapOffer[] = incomingRows.map((row) => {
      const requesterObj = {
        name: row.requesterName,
        firstName: row.requesterFirstName,
        lastName: row.requesterLastName,
        telegramUsername: row.requesterTelegramUsername,
      }
      const effectiveDeadline = row.slot.deadline ?? row.request.defaultDeadline
      return {
        slotId: row.slot.id,
        requestId: row.request.id,
        eventName: row.request.eventName,
        organization: row.request.organization,
        eventDate: row.request.eventDate.toISOString(),
        eventTime: row.request.eventTime,
        location: row.request.location,
        effectiveDeadline: effectiveDeadline.toISOString(),
        requesterName: formatUserDisplayName(requesterObj),
        requesterHandle: cardSync.formatPhotographerHandle(requesterObj),
        requestedAt: row.slot.replacementRequestedAt
          ? row.slot.replacementRequestedAt.toISOString()
          : null,
      }
    })

    const [candidateRows, activeCountRows] = await Promise.all([
      database
        .select({
          id: schema.user.id,
          name: schema.user.name,
          firstName: schema.user.firstName,
          lastName: schema.user.lastName,
          telegramUsername: schema.user.telegramUsername,
          image: schema.user.image,
        })
        .from(schema.user)
        .where(
          and(
            eq(schema.user.isMember, true),
            eq(schema.user.status, 'Active'),
            isNull(schema.user.bannedAt),
            ne(schema.user.id, userId)
          )
        )
        .orderBy(asc(schema.user.firstName), asc(schema.user.name)),
      database
        .select({
          userId: schema.requestPhotographer.photographerUserId,
          count: sql<number>`count(*)`,
        })
        .from(schema.requestPhotographer)
        .innerJoin(
          schema.photoRequest,
          eq(schema.requestPhotographer.requestId, schema.photoRequest.id)
        )
        .where(
          and(
            eq(schema.requestPhotographer.status, 'assigned'),
            isNull(schema.photoRequest.cancelledAt),
            isNull(schema.photoRequest.completedAt),
            isNull(schema.photoRequest.rejectedAt)
          )
        )
        .groupBy(schema.requestPhotographer.photographerUserId),
    ])

    const activeCountByUser = new Map<string, number>()
    for (const row of activeCountRows) {
      activeCountByUser.set(row.userId, Number(row.count) || 0)
    }

    const swapCandidates: SwapCandidate[] = candidateRows.map((c) => ({
      id: c.id,
      displayName: formatUserDisplayName(c),
      handle: cardSync.formatPhotographerHandle(c),
      image: c.image,
      activeRequestCount: activeCountByUser.get(c.id) ?? 0,
    }))

    return {
      active,
      history,
      incomingSwaps,
      swapCandidates,
    }
  }
)

export const getAllRequestsFn = createServerFn({ method: 'GET' })
  .inputValidator(RequestFiltersSchema)
  .handler(async ({ data }): Promise<PaginatedRequestsResponse> => {
    const { userId, member, database, schema, canManageRequests } =
      await requireMemberSession()
    const [
      { and, asc, eq, gte, inArray, isNotNull, isNull, lte },
      { formatUserDisplayName },
      cardSync,
      eligibilityMod,
      listFilters,
      statusMod,
    ] = await Promise.all([
      import('drizzle-orm'),
      import('@/lib/utils'),
      import('./card-sync'),
      import('./eligibility'),
      import('./list-filters'),
      import('./status'),
    ])

    const END_OF_DAY_MS = 86_399_999
    const conditions = []
    if (data.startDate) {
      const startMs = Date.parse(data.startDate)
      if (!Number.isNaN(startMs)) {
        conditions.push(gte(schema.photoRequest.eventDate, new Date(startMs)))
      }
    }
    if (data.endDate) {
      const endMs = Date.parse(data.endDate)
      if (!Number.isNaN(endMs)) {
        conditions.push(
          lte(schema.photoRequest.eventDate, new Date(endMs + END_OF_DAY_MS))
        )
      }
    }

    const requestRows = await database
      .select()
      .from(schema.photoRequest)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(schema.photoRequest.eventDate), asc(schema.photoRequest.id))

    const photographersByRequest = new Map<
      number,
      {
        photographers: RequestPhotographerInfo[]
        mySlotId: number | null
        myReplacementToUserId: string | null
      }
    >()

    const relatedUserIds = new Set<string>()
    for (const req of requestRows) {
      if (req.completedBy) relatedUserIds.add(req.completedBy)
      if (req.rejectedBy) relatedUserIds.add(req.rejectedBy)
    }

    if (requestRows.length > 0) {
      const slotRows = await database
        .select({
          slotId: schema.requestPhotographer.id,
          requestId: schema.requestPhotographer.requestId,
          userId: schema.requestPhotographer.photographerUserId,
          replacementToUserId: schema.requestPhotographer.replacementToUserId,
          name: schema.user.name,
          firstName: schema.user.firstName,
          lastName: schema.user.lastName,
          telegramUsername: schema.user.telegramUsername,
          image: schema.user.image,
        })
        .from(schema.requestPhotographer)
        .innerJoin(
          schema.user,
          eq(schema.requestPhotographer.photographerUserId, schema.user.id)
        )
        .where(eq(schema.requestPhotographer.status, 'assigned'))
        .orderBy(
          asc(schema.requestPhotographer.assignedAt),
          asc(schema.requestPhotographer.id)
        )

      for (const row of slotRows) {
        const entry = photographersByRequest.get(row.requestId) ?? {
          photographers: [],
          mySlotId: null,
          myReplacementToUserId: null,
        }
        entry.photographers.push({
          userId: row.userId,
          displayName: formatUserDisplayName(row),
          handle: cardSync.formatPhotographerHandle(row),
          image: row.image,
        })
        if (row.userId === userId) {
          entry.mySlotId = row.slotId
          entry.myReplacementToUserId = row.replacementToUserId
          if (row.replacementToUserId) {
            relatedUserIds.add(row.replacementToUserId)
          }
        }
        photographersByRequest.set(row.requestId, entry)
      }
    }

    const userLookup = new Map<
      string,
      { displayName: string; handle: string }
    >()
    if (relatedUserIds.size > 0) {
      const users = await database
        .select({
          id: schema.user.id,
          name: schema.user.name,
          firstName: schema.user.firstName,
          lastName: schema.user.lastName,
          telegramUsername: schema.user.telegramUsername,
        })
        .from(schema.user)
        .where(inArray(schema.user.id, [...relatedUserIds]))

      for (const u of users) {
        userLookup.set(u.id, {
          displayName: formatUserDisplayName(u),
          handle: cardSync.formatPhotographerHandle(u),
        })
      }
    }

    const approvedAlbumRequestIds = new Set<number>()
    if (requestRows.length > 0) {
      const approvedAlbumRows = await database
        .select({ requestId: schema.album.requestId })
        .from(schema.album)
        .where(
          and(
            isNotNull(schema.album.requestId),
            isNull(schema.album.deletedAt),
            eq(schema.album.reviewStatus, 'approved')
          )
        )
        .all()
      for (const a of approvedAlbumRows) {
        if (a.requestId !== null) approvedAlbumRequestIds.add(a.requestId)
      }
    }

    const allSummaries: RequestSummary[] = requestRows.map((req) => {
      const entry = photographersByRequest.get(req.id) ?? {
        photographers: [],
        mySlotId: null,
        myReplacementToUserId: null,
      }
      const status = statusMod.derivePhotoRequestStatus({
        cancelledAt: req.cancelledAt,
        completedAt: req.completedAt,
        rejectedAt: req.rejectedAt,
        photographersNeeded: req.photographersNeeded,
        activePhotographerCount: entry.photographers.length,
      })
      const targetInfo = entry.myReplacementToUserId
        ? userLookup.get(entry.myReplacementToUserId)
        : undefined
      const completedByInfo = req.completedBy
        ? userLookup.get(req.completedBy)
        : undefined
      const rejectedByInfo = req.rejectedBy
        ? userLookup.get(req.rejectedBy)
        : undefined

      return {
        id: req.id,
        status,
        eventName: req.eventName,
        organization: req.organization,
        eventDate: req.eventDate.toISOString(),
        eventTime: req.eventTime,
        location: req.location,
        reward: req.reward,
        photographersNeeded: req.photographersNeeded,
        defaultDeadline: req.defaultDeadline.toISOString(),
        createdAt: req.createdAt.toISOString(),
        completedAt: req.completedAt ? req.completedAt.toISOString() : null,
        completedByName: completedByInfo?.displayName ?? null,
        countsTowardSemesterTotal: req.countsTowardSemesterTotal,
        hasApprovedAlbum: approvedAlbumRequestIds.has(req.id),
        rejectedAt: req.rejectedAt ? req.rejectedAt.toISOString() : null,
        rejectedByName: rejectedByInfo?.displayName ?? null,
        rejectionReason: req.rejectionReason,
        cancelledAt: req.cancelledAt ? req.cancelledAt.toISOString() : null,
        customerName: req.customerName,
        customerHandle: formatCustomerHandle(
          req.customerName,
          req.customerTelegramUsername
        ),
        photographers: entry.photographers,
        mySlotId: entry.mySlotId,
        myPendingSwapTarget:
          entry.myReplacementToUserId &&
          targetInfo &&
          statusMod.isRequestOpen(req)
            ? {
                userId: entry.myReplacementToUserId,
                displayName: targetInfo.displayName,
                handle: targetInfo.handle,
              }
            : null,
      }
    })

    const filtered = listFilters.filterAndSortRequests(allSummaries, data)
    const offset = (data.page - 1) * data.limit
    const pageSlice = filtered.slice(offset, offset + data.limit)

    return {
      data: pageSlice,
      pagination: buildPageInfo(filtered.length, data.page, data.limit),
      canTakeRequests: eligibilityMod.isEligiblePhotographer(member),
      canManageRequests,
    }
  })

export const takeRequestFn = createServerFn({ method: 'POST' })
  .inputValidator(RequestIdSchema)
  .handler(async ({ data }) => {
    const { member, env } = await requireMemberSession()
    const { takePhotoRequestForMember } = await import('./take')
    const result = await takePhotoRequestForMember(env, {
      requestId: data.requestId,
      member,
    })
    if (!result.ok) {
      throw new UserError(result.message)
    }
    return {
      ...result,
      message: `You took Request #${result.requestId} (${result.photographerCount}/${result.photographersNeeded}).`,
    }
  })

export const proposeSwapFn = createServerFn({ method: 'POST' })
  .inputValidator(ProposeSwapSchema)
  .handler(async ({ data }) => {
    const { userId, env } = await requireMemberSession()
    const { proposePhotographerSwap } = await import('./swaps')
    const result = await proposePhotographerSwap(env, {
      slotId: data.slotId,
      requesterUserId: userId,
      targetUserId: data.targetUserId,
    })
    if (!result.ok) {
      throw new UserError(result.message)
    }
    return result
  })

export const cancelSwapFn = createServerFn({ method: 'POST' })
  .inputValidator(SlotIdSchema)
  .handler(async ({ data }) => {
    const { userId, env } = await requireMemberSession()
    const { cancelPhotographerSwap } = await import('./swaps')
    const result = await cancelPhotographerSwap(env, {
      slotId: data.slotId,
      requesterUserId: userId,
    })
    if (!result.ok) {
      throw new UserError(result.message)
    }
    return result
  })

export const respondSwapFn = createServerFn({ method: 'POST' })
  .inputValidator(RespondSwapSchema)
  .handler(async ({ data }) => {
    const { userId, env } = await requireMemberSession()
    const { respondToPhotographerSwap } = await import('./swaps')
    const result = await respondToPhotographerSwap(env, {
      slotId: data.slotId,
      targetUserId: userId,
      accept: data.accept,
    })
    if (!result.ok) {
      throw new UserError(result.message)
    }
    return result
  })

export const completeRequestFn = createServerFn({ method: 'POST' })
  .inputValidator(CompleteRequestSchema)
  .handler(async ({ data }) => {
    const { member, env } = await requireRequestManagerSession()
    const { completePhotoRequest } = await import('./manage')
    return await completePhotoRequest(env, {
      requestId: data.requestId,
      actor: member,
      countsTowardSemesterTotal: data.countsTowardSemesterTotal,
    })
  })

export const rejectRequestFn = createServerFn({ method: 'POST' })
  .inputValidator(RejectRequestSchema)
  .handler(async ({ data }) => {
    const { member, env } = await requireRequestManagerSession()
    const { rejectPhotoRequest } = await import('./manage')
    return await rejectPhotoRequest(env, {
      requestId: data.requestId,
      actor: member,
      reason: data.reason,
    })
  })

export const reopenRequestFn = createServerFn({ method: 'POST' })
  .inputValidator(RequestIdSchema)
  .handler(async ({ data }) => {
    const { member, env } = await requireRequestManagerSession()
    const { reopenPhotoRequest } = await import('./manage')
    return await reopenPhotoRequest(env, {
      requestId: data.requestId,
      actor: member,
    })
  })
