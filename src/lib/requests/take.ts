import { and, eq } from 'drizzle-orm'
import { db } from '@/db'
import { photoRequest, requestAssignment, user } from '@/db/schema'
import {
  loadRequestWithAssignments,
  type RequestNotificationEnv,
} from './card-sync'
import { flushRequestNotifications } from './notifications'
import { isRequestOpen } from './status'
import {
  isEligiblePhotographer,
  photographerIneligibilityReason,
} from './eligibility'

export type TakeRequestResult =
  | {
      ok: true
      assignmentId: number
      requestId: number
      assignedCount: number
      photographersNeeded: number
    }
  | {
      ok: false
      reason:
        | 'not_linked'
        | 'not_eligible'
        | 'not_found'
        | 'closed'
        | 'already_assigned'
        | 'full'
      message: string
    }

export async function takePhotoRequestByTelegramChat(
  env: RequestNotificationEnv,
  input: {
    requestId: number
    telegramChatId: string
  }
): Promise<TakeRequestResult> {
  const database = db(env.meriksirat_d1)
  const matches = await database
    .select({
      id: user.id,
      name: user.name,
      firstName: user.firstName,
      lastName: user.lastName,
      telegramUsername: user.telegramUsername,
      telegramChatId: user.telegramChatId,
      isMember: user.isMember,
      status: user.status,
      bannedAt: user.bannedAt,
    })
    .from(user)
    .where(eq(user.telegramChatId, input.telegramChatId))
    .limit(2)
    .all()
  const member = matches.length === 1 ? matches[0] : null

  if (!member) {
    return {
      ok: false,
      reason: 'not_linked',
      message:
        'Link your Meriksirat account with @MerikSiratBot first to take requests.',
    }
  }

  return await takePhotoRequestForMember(env, {
    requestId: input.requestId,
    member,
  })
}

export async function takePhotoRequestForMember(
  env: RequestNotificationEnv,
  input: {
    requestId: number
    member: {
      id: string
      name: string
      firstName: string | null
      lastName: string | null
      telegramUsername: string | null
      telegramChatId: string | null
      isMember: boolean
      status: string | null
      bannedAt: Date | null
    }
  }
): Promise<TakeRequestResult> {
  const { requestId, member } = input
  if (!isEligiblePhotographer(member)) {
    return {
      ok: false,
      reason: 'not_eligible',
      message: photographerIneligibilityReason(member),
    }
  }

  const database = db(env.meriksirat_d1)
  const existing = await database
    .select({
      id: requestAssignment.id,
    })
    .from(requestAssignment)
    .where(
      and(
        eq(requestAssignment.requestId, requestId),
        eq(requestAssignment.photographerUserId, member.id),
        eq(requestAssignment.status, 'assigned')
      )
    )
    .limit(1)
    .then((rows) => rows[0])

  if (existing) {
    return {
      ok: false,
      reason: 'already_assigned',
      message: 'You already have a photographer slot on this request.',
    }
  }

  const nowMs = Date.now()
  let changes = 0
  let assignmentId = 0

  try {
    const result = await env.meriksirat_d1
      .prepare(
        `INSERT INTO request_assignment (request_id, photographer_user_id, status, assigned_at, workflow_version)
         SELECT pr.id, u.id, 'assigned', ?, 1
         FROM photo_request pr JOIN user u ON u.id = ?
         WHERE pr.id = ?
           AND pr.cancelled_at IS NULL AND pr.completed_at IS NULL AND pr.rejected_at IS NULL
           AND u.is_member = 1 AND u.status = 'Active' AND u.banned_at IS NULL
           AND u.telegram_chat_id IS NOT NULL AND u.telegram_chat_id <> ''
           AND (SELECT count(*) FROM user linked WHERE linked.telegram_chat_id = u.telegram_chat_id) = 1
           AND NOT EXISTS (SELECT 1 FROM request_assignment ra
             WHERE ra.request_id = pr.id AND ra.photographer_user_id = u.id AND ra.status = 'assigned')
           AND (
             SELECT COUNT(*)
             FROM request_assignment ra
             WHERE ra.request_id = pr.id AND ra.status = 'assigned'
           ) < pr.photographers_needed`
      )
      .bind(nowMs, member.id, requestId)
      .run()

    changes = result.meta?.changes ?? 0
    assignmentId = Number(result.meta?.last_row_id ?? 0)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (msg.includes('UNIQUE constraint failed')) {
      return {
        ok: false,
        reason: 'already_assigned',
        message: 'You already have a photographer slot on this request.',
      }
    }
    throw error
  }

  if (changes === 0) {
    const req = await database
      .select({
        id: photoRequest.id,
        cancelledAt: photoRequest.cancelledAt,
        completedAt: photoRequest.completedAt,
        rejectedAt: photoRequest.rejectedAt,
      })
      .from(photoRequest)
      .where(eq(photoRequest.id, requestId))
      .limit(1)
      .then((rows) => rows[0])

    if (!req) {
      return {
        ok: false,
        reason: 'not_found',
        message: 'This request no longer exists.',
      }
    }
    if (!isRequestOpen(req)) {
      return {
        ok: false,
        reason: 'closed',
        message: 'This request is closed.',
      }
    }
    return {
      ok: false,
      reason: 'full',
      message: 'All photographer slots for this request are already taken.',
    }
  }

  const synced = await loadRequestWithAssignments(env.meriksirat_d1, requestId)
  const assignedCount = synced?.assigned.length ?? 1
  const photographersNeeded = synced?.request.photographersNeeded ?? 1
  await flushRequestNotifications(database, env)

  return {
    ok: true,
    assignmentId,
    requestId,
    assignedCount,
    photographersNeeded,
  }
}
