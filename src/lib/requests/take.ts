import { and, eq } from 'drizzle-orm'
import { db } from '@/db'
import { photoRequest, requestAssignment, user } from '@/db/schema'
import { formatDate } from '@/lib/format'
import { escapeHtml } from '@/lib/telegram/log-format'
import {
  formatPhotographerHandle,
  notifyCustomerMessage,
  notifyMemberMessage,
  syncRequestGroupCard,
  type RequestNotificationEnv,
} from './card-sync'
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
        | 'cancelled'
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
  const member = await database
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
    .limit(1)
    .then((rows) => rows[0])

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
      message: 'You are already assigned to this request.',
    }
  }

  const nowMs = Date.now()
  let changes = 0
  let assignmentId = 0

  try {
    const result = await env.meriksirat_d1
      .prepare(
        `INSERT INTO request_assignment (request_id, photographer_user_id, status, assigned_at)
         SELECT pr.id, ?, 'assigned', ?
         FROM photo_request pr
         WHERE pr.id = ?
           AND pr.cancelled_at IS NULL
           AND (
             SELECT COUNT(*)
             FROM request_assignment ra
             WHERE ra.request_id = pr.id AND ra.status = 'assigned'
           ) < pr.photographers_needed`
      )
      .bind(member.id, nowMs, requestId)
      .run()

    changes = result.meta?.changes ?? 0
    assignmentId = Number(result.meta?.last_row_id ?? 0)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (msg.includes('UNIQUE constraint failed')) {
      return {
        ok: false,
        reason: 'already_assigned',
        message: 'You are already assigned to this request.',
      }
    }
    throw error
  }

  if (changes === 0) {
    const req = await database
      .select({
        id: photoRequest.id,
        cancelledAt: photoRequest.cancelledAt,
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
    if (req.cancelledAt) {
      return {
        ok: false,
        reason: 'cancelled',
        message: 'This request has been cancelled.',
      }
    }
    return {
      ok: false,
      reason: 'full',
      message: 'All photographer slots for this request are already taken.',
    }
  }

  const synced = await syncRequestGroupCard(env, requestId)
  const req = synced?.request
  const assignedCount = synced?.assigned.length ?? 1
  const photographersNeeded = req?.photographersNeeded ?? 1
  const handle = formatPhotographerHandle(member)

  if (req) {
    await notifyMemberMessage(
      env,
      member.telegramChatId,
      [
        `✅ <b>You took Request #${req.id}</b>`,
        '',
        escapeHtml(req.eventName),
        escapeHtml(req.organization),
        `${escapeHtml(formatDate(req.eventDate))} | ${escapeHtml(req.eventTime)}`,
        escapeHtml(req.location),
        '',
        `⏳ Album deadline: ${escapeHtml(formatDate(req.defaultDeadline))}`,
        '',
        'View your assignments or request a photographer swap anytime under <b>📸 My Assignments</b>.',
      ].join('\n')
    )

    await notifyCustomerMessage(
      env,
      req.customerTelegramChatId,
      [
        `📸 <b>Update on Request #${req.id}</b>`,
        '',
        `${escapeHtml(handle)} has been assigned to photograph <b>${escapeHtml(req.eventName)}</b>.`,
        `Photographers assigned: <b>${assignedCount}/${photographersNeeded}</b>`,
      ].join('\n')
    )
  }

  return {
    ok: true,
    assignmentId,
    requestId,
    assignedCount,
    photographersNeeded,
  }
}
