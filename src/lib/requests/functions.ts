import { createServerFn } from '@tanstack/react-start'
import { UserError } from '@/lib/user-error'
import { buildPageInfo } from '@/lib/pagination'
import {
  AssignmentIdSchema,
  ManageRequestSchema,
  ProposeSwapSchema,
  RequestFiltersSchema,
  RequestIdSchema,
  RespondSwapSchema,
  type AssignmentSummary,
  type IncomingSwapOffer,
  type MyAssignmentsPayload,
  type PaginatedRequestsResponse,
  type RequestAssignedPhotographer,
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
  ] = await Promise.all([
    import('@tanstack/react-start/server'),
    import('cloudflare:workers'),
    import('@/lib/auth/resolve-session'),
    import('@/db'),
    import('drizzle-orm'),
    import('@/db/schema'),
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
      isMember: schema.user.isMember,
      status: schema.user.status,
      bannedAt: schema.user.bannedAt,
    })
    .from(schema.user)
    .where(eq(schema.user.id, session.user.id))
    .limit(1)
    .then((rows) => rows[0])

  const permissions = member
    ? await (
        await import('@/lib/roles/server')
      ).loadPermissions(database, member.id)
    : []
  if (
    !member ||
    (!member.isMember && !permissions.includes('canManageRequests'))
  ) {
    throw new UserError('Only club members can access photography requests.')
  }

  return { userId: member.id, member, env, database, schema, permissions }
}

function formatCustomerHandle(
  customerName: string,
  customerTelegramUsername?: string | null
): string {
  const clean = customerTelegramUsername?.replace(/^@/, '').trim()
  return clean ? `@${clean}` : customerName
}

export const getMyAssignmentsFn = createServerFn({ method: 'GET' }).handler(
  async (): Promise<MyAssignmentsPayload> => {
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
        assignment: schema.requestAssignment,
        request: schema.photoRequest,
      })
      .from(schema.requestAssignment)
      .innerJoin(
        schema.photoRequest,
        eq(schema.requestAssignment.requestId, schema.photoRequest.id)
      )
      .where(eq(schema.requestAssignment.photographerUserId, userId))
      .orderBy(
        asc(schema.photoRequest.eventDate),
        desc(schema.requestAssignment.assignedAt)
      )

    const requestIds = [...new Set(rows.map((r) => r.request.id))]
    const assignedByRequest = new Map<
      number,
      {
        handles: string[]
        userIds: string[]
        photographers: RequestAssignedPhotographer[]
      }
    >()
    if (requestIds.length > 0) {
      const assignedRows = await database
        .select({
          requestId: schema.requestAssignment.requestId,
          userId: schema.requestAssignment.photographerUserId,
          name: schema.user.name,
          firstName: schema.user.firstName,
          lastName: schema.user.lastName,
          telegramUsername: schema.user.telegramUsername,
          image: schema.user.image,
        })
        .from(schema.requestAssignment)
        .innerJoin(
          schema.user,
          eq(schema.requestAssignment.photographerUserId, schema.user.id)
        )
        .where(
          and(
            inArray(schema.requestAssignment.requestId, requestIds),
            eq(schema.requestAssignment.status, 'assigned')
          )
        )
        .orderBy(
          asc(schema.requestAssignment.assignedAt),
          asc(schema.requestAssignment.id)
        )

      for (const assignedRow of assignedRows) {
        const entry = assignedByRequest.get(assignedRow.requestId) ?? {
          handles: [],
          userIds: [],
          photographers: [],
        }
        const handle = cardSync.formatPhotographerHandle(assignedRow)
        entry.handles.push(handle)
        entry.userIds.push(assignedRow.userId)
        entry.photographers.push({
          userId: assignedRow.userId,
          displayName: formatUserDisplayName(assignedRow),
          handle,
          image: assignedRow.image,
        })
        assignedByRequest.set(assignedRow.requestId, entry)
      }
    }

    const swapTargetIds = [
      ...new Set(
        rows
          .map((r) => r.assignment.replacementToUserId)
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

    const active: AssignmentSummary[] = []
    const history: AssignmentSummary[] = []

    for (const { assignment, request } of rows) {
      const assignedEntry = assignedByRequest.get(request.id) ?? {
        handles: [],
        userIds: [],
        photographers: [],
      }
      const requestStatus = statusMod.derivePhotoRequestStatus({
        cancelledAt: request.cancelledAt,
        completedAt: request.completedAt,
        rejectedAt: request.rejectedAt,
        photographersNeeded: request.photographersNeeded,
        activeAssignmentCount: assignedEntry.handles.length,
      })
      const displayStatus = statusMod.getAssignmentDisplayStatus(
        assignment.status,
        requestStatus
      )
      const effectiveDeadline = assignment.deadline ?? request.defaultDeadline
      const targetInfo = assignment.replacementToUserId
        ? targetMap.get(assignment.replacementToUserId)
        : undefined

      const summary: AssignmentSummary = {
        id: assignment.id,
        requestId: request.id,
        status: assignment.status,
        requestStatus,
        displayStatus,
        eventName: request.eventName,
        organization: request.organization,
        eventDate: request.eventDate.toISOString(),
        eventTime: request.eventTime,
        location: request.location,
        reward: request.reward,
        effectiveDeadline: effectiveDeadline.toISOString(),
        assignedAt: assignment.assignedAt.toISOString(),
        photographersNeeded: request.photographersNeeded,
        assignedPhotographers: assignedEntry.handles,
        assignedUserIds: assignedEntry.userIds,
        photographers: assignedEntry.photographers,
        customerName: request.customerName,
        customerHandle: formatCustomerHandle(
          request.customerName,
          request.customerTelegramUsername
        ),
        pendingSwapTarget:
          assignment.replacementToUserId && targetInfo
            ? {
                userId: assignment.replacementToUserId,
                displayName: targetInfo.displayName,
                handle: targetInfo.handle,
                requestedAt: assignment.replacementRequestedAt
                  ? assignment.replacementRequestedAt.toISOString()
                  : null,
              }
            : null,
      }

      if (
        assignment.status === 'assigned' &&
        statusMod.isRequestOpen(request)
      ) {
        active.push(summary)
      } else {
        history.push(summary)
      }
    }

    const incomingRows = await database
      .select({
        assignment: schema.requestAssignment,
        request: schema.photoRequest,
        requesterName: schema.user.name,
        requesterFirstName: schema.user.firstName,
        requesterLastName: schema.user.lastName,
        requesterTelegramUsername: schema.user.telegramUsername,
      })
      .from(schema.requestAssignment)
      .innerJoin(
        schema.photoRequest,
        eq(schema.requestAssignment.requestId, schema.photoRequest.id)
      )
      .innerJoin(
        schema.user,
        eq(schema.requestAssignment.photographerUserId, schema.user.id)
      )
      .where(
        and(
          eq(schema.requestAssignment.replacementToUserId, userId),
          eq(schema.requestAssignment.status, 'assigned'),
          isNull(schema.photoRequest.cancelledAt),
          isNull(schema.photoRequest.completedAt),
          isNull(schema.photoRequest.rejectedAt)
        )
      )
      .orderBy(desc(schema.requestAssignment.replacementRequestedAt))

    const incomingSwaps: IncomingSwapOffer[] = incomingRows.map((row) => {
      const requesterObj = {
        name: row.requesterName,
        firstName: row.requesterFirstName,
        lastName: row.requesterLastName,
        telegramUsername: row.requesterTelegramUsername,
      }
      const effectiveDeadline =
        row.assignment.deadline ?? row.request.defaultDeadline
      return {
        assignmentId: row.assignment.id,
        requestId: row.request.id,
        eventName: row.request.eventName,
        organization: row.request.organization,
        eventDate: row.request.eventDate.toISOString(),
        eventTime: row.request.eventTime,
        location: row.request.location,
        effectiveDeadline: effectiveDeadline.toISOString(),
        requesterName: formatUserDisplayName(requesterObj),
        requesterHandle: cardSync.formatPhotographerHandle(requesterObj),
        requestedAt: row.assignment.replacementRequestedAt
          ? row.assignment.replacementRequestedAt.toISOString()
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
          userId: schema.requestAssignment.photographerUserId,
          count: sql<number>`count(*)`,
        })
        .from(schema.requestAssignment)
        .innerJoin(
          schema.photoRequest,
          eq(schema.requestAssignment.requestId, schema.photoRequest.id)
        )
        .where(
          and(
            eq(schema.requestAssignment.status, 'assigned'),
            isNull(schema.photoRequest.cancelledAt),
            isNull(schema.photoRequest.completedAt),
            isNull(schema.photoRequest.rejectedAt)
          )
        )
        .groupBy(schema.requestAssignment.photographerUserId),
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
      activeAssignmentCount: activeCountByUser.get(c.id) ?? 0,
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
    const { userId, member, database, schema, permissions } =
      await requireMemberSession()
    const [
      { and, asc, eq, gte, inArray, isNull, lte },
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

    const assignedByRequest = new Map<
      number,
      {
        photographers: RequestAssignedPhotographer[]
        myAssignmentId: number | null
        myReplacementToUserId: string | null
      }
    >()

    const mySwapTargetIds = new Set<string>()
    if (requestRows.length > 0) {
      const assignmentRows = await database
        .select({
          assignmentId: schema.requestAssignment.id,
          requestId: schema.requestAssignment.requestId,
          userId: schema.requestAssignment.photographerUserId,
          replacementToUserId: schema.requestAssignment.replacementToUserId,
          name: schema.user.name,
          firstName: schema.user.firstName,
          lastName: schema.user.lastName,
          telegramUsername: schema.user.telegramUsername,
          image: schema.user.image,
        })
        .from(schema.requestAssignment)
        .innerJoin(
          schema.user,
          eq(schema.requestAssignment.photographerUserId, schema.user.id)
        )
        .where(eq(schema.requestAssignment.status, 'assigned'))
        .orderBy(
          asc(schema.requestAssignment.assignedAt),
          asc(schema.requestAssignment.id)
        )

      for (const row of assignmentRows) {
        const entry = assignedByRequest.get(row.requestId) ?? {
          photographers: [],
          myAssignmentId: null,
          myReplacementToUserId: null,
        }
        entry.photographers.push({
          userId: row.userId,
          displayName: formatUserDisplayName(row),
          handle: cardSync.formatPhotographerHandle(row),
          image: row.image,
        })
        if (row.userId === userId) {
          entry.myAssignmentId = row.assignmentId
          entry.myReplacementToUserId = row.replacementToUserId
          if (row.replacementToUserId) {
            mySwapTargetIds.add(row.replacementToUserId)
          }
        }
        assignedByRequest.set(row.requestId, entry)
      }
    }

    const swapTargetMap = new Map<
      string,
      { displayName: string; handle: string }
    >()
    if (mySwapTargetIds.size > 0) {
      const targetUsers = await database
        .select({
          id: schema.user.id,
          name: schema.user.name,
          firstName: schema.user.firstName,
          lastName: schema.user.lastName,
          telegramUsername: schema.user.telegramUsername,
        })
        .from(schema.user)
        .where(inArray(schema.user.id, [...mySwapTargetIds]))

      for (const u of targetUsers) {
        swapTargetMap.set(u.id, {
          displayName: formatUserDisplayName(u),
          handle: cardSync.formatPhotographerHandle(u),
        })
      }
    }

    const canManageRequests = permissions.includes('canManageRequests')
    const albumRows =
      canManageRequests && requestRows.length
        ? await database
            .select({
              id: schema.album.id,
              title: schema.album.title,
              reviewStatus: schema.album.reviewStatus,
              requestId: schema.album.requestId,
            })
            .from(schema.album)
            .where(
              and(
                inArray(
                  schema.album.requestId,
                  requestRows.map((row) => row.id)
                ),
                isNull(schema.album.deletedAt)
              )
            )
            .all()
        : []
    const allSummaries: RequestSummary[] = requestRows.map((req) => {
      const assigned = assignedByRequest.get(req.id) ?? {
        photographers: [],
        myAssignmentId: null,
        myReplacementToUserId: null,
      }
      const status = statusMod.derivePhotoRequestStatus({
        cancelledAt: req.cancelledAt,
        completedAt: req.completedAt,
        rejectedAt: req.rejectedAt,
        photographersNeeded: req.photographersNeeded,
        activeAssignmentCount: assigned.photographers.length,
      })
      const targetInfo = assigned.myReplacementToUserId
        ? swapTargetMap.get(assigned.myReplacementToUserId)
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
        cancelledAt: req.cancelledAt ? req.cancelledAt.toISOString() : null,
        rejectionReason: req.rejectionReason,
        updatedAt: req.updatedAt.toISOString(),
        linkedAlbums: albumRows
          .filter((a) => a.requestId === req.id)
          .map(({ id, title, reviewStatus }) => ({ id, title, reviewStatus })),
        customerName: req.customerName,
        customerHandle:
          canManageRequests || assigned.myAssignmentId !== null
            ? formatCustomerHandle(
                req.customerName,
                req.customerTelegramUsername
              )
            : '',
        assignedPhotographers: assigned.photographers,
        myAssignmentId: assigned.myAssignmentId,
        myPendingSwapTarget:
          assigned.myReplacementToUserId && targetInfo
            ? {
                userId: assigned.myReplacementToUserId,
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
      canTakeRequests:
        eligibilityMod.isEligiblePhotographer(member) &&
        !!member.telegramChatId,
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
      message: `Request taken (${result.assignedCount}/${result.photographersNeeded}).`,
    }
  })

export const proposeSwapFn = createServerFn({ method: 'POST' })
  .inputValidator(ProposeSwapSchema)
  .handler(async ({ data }) => {
    const { userId, env } = await requireMemberSession()
    const { proposeAssignmentSwap } = await import('./swaps')
    const result = await proposeAssignmentSwap(env, {
      assignmentId: data.assignmentId,
      requesterUserId: userId,
      targetUserId: data.targetUserId,
    })
    if (!result.ok) {
      throw new UserError(result.message)
    }
    return result
  })

export const cancelSwapFn = createServerFn({ method: 'POST' })
  .inputValidator(AssignmentIdSchema)
  .handler(async ({ data }) => {
    const { userId, env } = await requireMemberSession()
    const { cancelAssignmentSwap } = await import('./swaps')
    const result = await cancelAssignmentSwap(env, {
      assignmentId: data.assignmentId,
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
    const { respondToAssignmentSwap } = await import('./swaps')
    const result = await respondToAssignmentSwap(env, {
      assignmentId: data.assignmentId,
      targetUserId: userId,
      accept: data.accept,
    })
    if (!result.ok) {
      throw new UserError(result.message)
    }
    return result
  })

export const manageRequestFn = createServerFn({ method: 'POST' })
  .inputValidator(ManageRequestSchema)
  .handler(async ({ data }) => {
    const { userId, env } = await requireMemberSession()
    const { managePhotoRequest } = await import('./manage')
    return managePhotoRequest(env, { ...data, actorId: userId })
  })
