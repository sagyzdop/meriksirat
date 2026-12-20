import { and, eq, isNull, sql } from 'drizzle-orm'
import { db } from '@/db'
import { photoRequest, requestAssignment, user } from '@/db/schema'
import {
  formatPhotographerHandle,
  type RequestNotificationEnv,
} from './card-sync'
import { normalizeTelegramUsername } from './eligibility'
import { flushRequestNotifications } from './notifications'
import { isRequestOpen } from './status'

export type SwapActionResult =
  { ok: true; message: string } | { ok: false; message: string }

const unavailable = {
  ok: false,
  message: 'This swap is no longer available.',
} as const

const openRequest = sql`exists (
  select 1 from photo_request r where r.id = ${requestAssignment.requestId}
  and r.cancelled_at is null and r.completed_at is null and r.rejected_at is null
)`

function activeMember(userId: string) {
  return sql`exists (
    select 1 from user u where u.id = ${userId}
      and u.is_member = 1 and u.status = 'Active' and u.banned_at is null
      and u.telegram_chat_id is not null and u.telegram_chat_id <> ''
      and (select count(*) from user linked where linked.telegram_chat_id = u.telegram_chat_id) = 1
  )`
}

function notOnRequest(requestId: number, userId: string) {
  return sql`not exists (
    select 1 from request_assignment existing where existing.request_id = ${requestId}
      and existing.photographer_user_id = ${userId} and existing.status = 'assigned'
  )`
}

async function findTarget(
  d1: D1Database,
  lookup: { targetUserId?: string; targetUsername?: string }
) {
  const username = normalizeTelegramUsername(lookup.targetUsername ?? '')
  if (!lookup.targetUserId && !username) return null
  const rows = await db(d1)
    .select({
      id: user.id,
      name: user.name,
      firstName: user.firstName,
      lastName: user.lastName,
      telegramUsername: user.telegramUsername,
    })
    .from(user)
    .where(
      lookup.targetUserId
        ? eq(user.id, lookup.targetUserId)
        : sql`lower(ltrim(${user.telegramUsername}, '@')) = ${username}`
    )
    .limit(2)
    .all()
  return rows.length === 1 ? rows[0] : null
}

export async function proposeAssignmentSwap(
  env: RequestNotificationEnv,
  input: {
    assignmentId: number
    requesterUserId: string
    targetUserId?: string
    targetUsername?: string
  }
): Promise<SwapActionResult> {
  const database = db(env.meriksirat_d1)
  const row = await database
    .select({ assignment: requestAssignment, request: photoRequest })
    .from(requestAssignment)
    .innerJoin(photoRequest, eq(requestAssignment.requestId, photoRequest.id))
    .where(
      and(
        eq(requestAssignment.id, input.assignmentId),
        eq(requestAssignment.photographerUserId, input.requesterUserId)
      )
    )
    .get()
  if (
    !row ||
    row.assignment.status !== 'assigned' ||
    !isRequestOpen(row.request)
  )
    return unavailable
  if (row.assignment.replacementToUserId) {
    return {
      ok: false,
      message: 'Cancel the pending swap before offering another.',
    }
  }
  const target = await findTarget(env.meriksirat_d1, input)
  if (!target || target.id === input.requesterUserId) {
    return { ok: false, message: 'Choose another active, linked club member.' }
  }
  const changed = await database
    .update(requestAssignment)
    .set({
      replacementToUserId: target.id,
      replacementRequestedAt: new Date(),
      workflowVersion: sql`${requestAssignment.workflowVersion} + 1`,
      lastActionBy: input.requesterUserId,
      lastSwapOutcome: 'offered',
    })
    .where(
      and(
        eq(requestAssignment.id, input.assignmentId),
        eq(requestAssignment.photographerUserId, input.requesterUserId),
        eq(requestAssignment.status, 'assigned'),
        isNull(requestAssignment.replacementToUserId),
        openRequest,
        activeMember(input.requesterUserId),
        activeMember(target.id),
        notOnRequest(row.request.id, target.id)
      )
    )
    .returning({ id: requestAssignment.id })
    .get()
  if (!changed) return unavailable
  await flushRequestNotifications(database, env)
  return {
    ok: true,
    message: `Swap offer sent to ${formatPhotographerHandle(target)}. They can accept or decline it in the bot or on the website.`,
  }
}

export async function cancelAssignmentSwap(
  env: RequestNotificationEnv,
  input: { assignmentId: number; requesterUserId: string }
): Promise<SwapActionResult> {
  const database = db(env.meriksirat_d1)
  const existing = await database
    .select({ targetId: requestAssignment.replacementToUserId })
    .from(requestAssignment)
    .where(
      and(
        eq(requestAssignment.id, input.assignmentId),
        eq(requestAssignment.photographerUserId, input.requesterUserId),
        eq(requestAssignment.status, 'assigned')
      )
    )
    .get()
  if (!existing?.targetId) return unavailable
  const changed = await database
    .update(requestAssignment)
    .set({
      replacementToUserId: null,
      replacementRequestedAt: null,
      workflowVersion: sql`${requestAssignment.workflowVersion} + 1`,
      lastActionBy: input.requesterUserId,
      lastSwapOutcome: 'cancelled',
    })
    .where(
      and(
        eq(requestAssignment.id, input.assignmentId),
        eq(requestAssignment.photographerUserId, input.requesterUserId),
        eq(requestAssignment.status, 'assigned'),
        eq(requestAssignment.replacementToUserId, existing.targetId),
        openRequest,
        activeMember(input.requesterUserId)
      )
    )
    .returning({ id: requestAssignment.id })
    .get()
  if (!changed) return unavailable
  await flushRequestNotifications(database, env)
  return { ok: true, message: 'Pending swap offer cancelled.' }
}

export async function respondToAssignmentSwap(
  env: RequestNotificationEnv,
  input: { assignmentId: number; targetUserId: string; accept: boolean }
): Promise<SwapActionResult> {
  const database = db(env.meriksirat_d1)
  const row = await database
    .select({ assignment: requestAssignment, request: photoRequest })
    .from(requestAssignment)
    .innerJoin(photoRequest, eq(requestAssignment.requestId, photoRequest.id))
    .where(
      and(
        eq(requestAssignment.id, input.assignmentId),
        eq(requestAssignment.status, 'assigned'),
        eq(requestAssignment.replacementToUserId, input.targetUserId)
      )
    )
    .get()
  if (!row || !isRequestOpen(row.request)) return unavailable
  try {
    const changed = await database
      .update(requestAssignment)
      .set({
        ...(input.accept ? { status: 'replaced' as const } : {}),
        replacementToUserId: null,
        replacementRequestedAt: null,
        workflowVersion: sql`${requestAssignment.workflowVersion} + 1`,
        lastActionBy: input.targetUserId,
        lastSwapOutcome: input.accept ? 'accepted' : 'declined',
      })
      .where(
        and(
          eq(requestAssignment.id, input.assignmentId),
          eq(requestAssignment.status, 'assigned'),
          eq(requestAssignment.replacementToUserId, input.targetUserId),
          openRequest,
          activeMember(input.targetUserId),
          ...(input.accept
            ? [
                activeMember(row.assignment.photographerUserId),
                notOnRequest(row.request.id, input.targetUserId),
              ]
            : [])
        )
      )
      .returning({ id: requestAssignment.id })
      .get()
    if (!changed) return unavailable
  } catch (error) {
    // The replacement and original slot update are atomic in the DB trigger.
    const text = error instanceof Error ? error.message : ''
    if (/constraint|swap/i.test(text)) return unavailable
    throw error
  }
  await flushRequestNotifications(database, env)
  return {
    ok: true,
    message: input.accept
      ? 'Swap accepted. You are now a photographer on the request.'
      : 'Swap offer declined.',
  }
}
