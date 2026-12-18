import { createServerFn } from '@tanstack/react-start'
import { UserError } from '@/lib/user-error'
import {
  AssignmentIdSchema,
  ProposeSwapSchema,
  RespondSwapSchema,
  type AssignmentSummary,
  type IncomingSwapOffer,
  type MyAssignmentsPayload,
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
    throw new UserError('Please sign in to view assignments.')
  }

  const database = db(env.meriksirat_d1 as D1Database)
  const member = await database
    .select({
      id: schema.user.id,
      isMember: schema.user.isMember,
      status: schema.user.status,
      bannedAt: schema.user.bannedAt,
    })
    .from(schema.user)
    .where(eq(schema.user.id, session.user.id))
    .limit(1)
    .then((rows) => rows[0])

  if (!member || !member.isMember) {
    throw new UserError('Only club members can access photography assignments.')
  }

  return { userId: member.id, env, database, schema }
}

export const getMyAssignmentsFn = createServerFn({ method: 'GET' }).handler(
  async (): Promise<MyAssignmentsPayload> => {
    const { userId, env, database, schema } = await requireMemberSession()
    const [
      { and, asc, desc, eq, isNull, ne },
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
    const assignedByRequest = await cardSync.loadAssignedHandlesByRequestIds(
      env.meriksirat_d1 as D1Database,
      requestIds
    )

    const swapTargetIds = [
      ...new Set(
        rows
          .map((r) => r.assignment.replacementToUserId)
          .filter((id): id is string => id !== null)
      ),
    ]
    const targetMap = new Map<string, { displayName: string; handle: string }>()
    for (const targetId of swapTargetIds) {
      const u = await database
        .select({
          name: schema.user.name,
          firstName: schema.user.firstName,
          lastName: schema.user.lastName,
          telegramUsername: schema.user.telegramUsername,
        })
        .from(schema.user)
        .where(eq(schema.user.id, targetId))
        .limit(1)
        .then((res) => res[0])
      if (u) {
        targetMap.set(targetId, {
          displayName: formatUserDisplayName(u),
          handle: cardSync.formatPhotographerHandle(u),
        })
      }
    }

    const active: AssignmentSummary[] = []
    const history: AssignmentSummary[] = []

    for (const { assignment, request } of rows) {
      const assignedPhotographers = assignedByRequest.get(request.id) ?? []
      const requestStatus = statusMod.derivePhotoRequestStatus({
        cancelledAt: request.cancelledAt,
        photographersNeeded: request.photographersNeeded,
        activeAssignmentCount: assignedPhotographers.length,
      })
      const effectiveDeadline = assignment.deadline ?? request.defaultDeadline
      const targetInfo = assignment.replacementToUserId
        ? targetMap.get(assignment.replacementToUserId)
        : undefined

      const summary: AssignmentSummary = {
        id: assignment.id,
        requestId: request.id,
        status: assignment.status,
        requestStatus,
        eventName: request.eventName,
        organization: request.organization,
        eventDate: request.eventDate.toISOString(),
        eventTime: request.eventTime,
        location: request.location,
        reward: request.reward,
        effectiveDeadline: effectiveDeadline.toISOString(),
        assignedAt: assignment.assignedAt.toISOString(),
        photographersNeeded: request.photographersNeeded,
        assignedPhotographers,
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

      if (assignment.status === 'assigned' && !request.cancelledAt) {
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
          isNull(schema.photoRequest.cancelledAt)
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

    const candidateRows = await database
      .select({
        id: schema.user.id,
        name: schema.user.name,
        firstName: schema.user.firstName,
        lastName: schema.user.lastName,
        telegramUsername: schema.user.telegramUsername,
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
      .orderBy(asc(schema.user.firstName), asc(schema.user.name))

    const swapCandidates: SwapCandidate[] = candidateRows.map((c) => ({
      id: c.id,
      displayName: formatUserDisplayName(c),
      handle: cardSync.formatPhotographerHandle(c),
    }))

    return {
      active,
      history,
      incomingSwaps,
      swapCandidates,
    }
  }
)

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
