import { and, eq } from 'drizzle-orm'
import { db } from '@/db'
import { photoRequest, requestPhotographer, user } from '@/db/schema'
import { formatDate } from '@/lib/format'
import { escapeHtml } from '@/lib/telegram/log-format'
import { logRequestActivity } from '@/lib/telegram/logging'
import { formatUserDisplayName } from '@/lib/utils'
import {
  notifyCustomerMessage,
  notifyMemberMessage,
  syncRequestGroupCard,
  type RequestNotificationEnv,
} from './card-sync'
import {
  isEligiblePhotographer,
  photographerIneligibilityReason,
} from './eligibility'
import { formatCustomerTakenMessage } from './format'

export type TakeRequestResult =
  | {
      ok: true
      slotId: number
      requestId: number
      photographerCount: number
      photographersNeeded: number
    }
  | {
      ok: false
      reason:
        | 'not_linked'
        | 'not_eligible'
        | 'not_found'
        | 'closed'
        | 'already_taken'
        | 'full'
      message: string
    }

function formatActorLabel(member: {
  name: string
  firstName: string | null
  lastName: string | null
  telegramUsername: string | null
}): string {
  const display = formatUserDisplayName(member)
  const clean = member.telegramUsername?.replace(/^@/, '').trim()
  return clean ? `${display} (@${clean})` : display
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
      id: requestPhotographer.id,
    })
    .from(requestPhotographer)
    .where(
      and(
        eq(requestPhotographer.requestId, requestId),
        eq(requestPhotographer.photographerUserId, member.id),
        eq(requestPhotographer.status, 'assigned')
      )
    )
    .limit(1)
    .then((rows) => rows[0])

  if (existing) {
    return {
      ok: false,
      reason: 'already_taken',
      message: 'You already have a photographer slot on this request.',
    }
  }

  const nowMs = Date.now()
  let changes = 0
  let slotId = 0

  try {
    const result = await env.meriksirat_d1
      .prepare(
        `INSERT INTO request_photographer (request_id, photographer_user_id, status, assigned_at)
         SELECT pr.id, ?, 'assigned', ?
         FROM photo_request pr
         WHERE pr.id = ?
           AND pr.cancelled_at IS NULL
           AND pr.completed_at IS NULL
           AND pr.rejected_at IS NULL
           AND (
             SELECT COUNT(*)
             FROM request_photographer rp
             WHERE rp.request_id = pr.id AND rp.status = 'assigned'
           ) < pr.photographers_needed`
      )
      .bind(member.id, nowMs, requestId)
      .run()

    changes = result.meta?.changes ?? 0
    slotId = Number(result.meta?.last_row_id ?? 0)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (msg.includes('UNIQUE constraint failed')) {
      return {
        ok: false,
        reason: 'already_taken',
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
    if (req.cancelledAt) {
      return {
        ok: false,
        reason: 'closed',
        message: 'This request has been cancelled.',
      }
    }
    if (req.completedAt) {
      return {
        ok: false,
        reason: 'closed',
        message: 'This request is already completed.',
      }
    }
    if (req.rejectedAt) {
      return {
        ok: false,
        reason: 'closed',
        message: 'This request has been rejected.',
      }
    }
    return {
      ok: false,
      reason: 'full',
      message: 'All photographer slots for this request are already taken.',
    }
  }

  const slotRankRow = await env.meriksirat_d1
    .prepare(
      `SELECT COUNT(*) AS rank
       FROM request_photographer
       WHERE request_id = ? AND status = 'assigned' AND id <= ?`
    )
    .bind(requestId, slotId)
    .first<{ rank: number }>()
  const slotRank = Number(slotRankRow?.rank ?? 0)

  const synced = await syncRequestGroupCard(env, requestId)
  const req = synced?.request
  const photographers = synced?.photographers ?? []
  const photographerCount = photographers.length || 1
  const photographersNeeded = req?.photographersNeeded ?? 1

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
        'View your requests or swap photographer anytime under <b>📸 My Requests</b>.',
      ].join('\n')
    )

    if (slotRank === photographersNeeded) {
      await notifyCustomerMessage(
        env,
        req.customerTelegramChatId,
        formatCustomerTakenMessage(
          req,
          photographers.map((p) => p.handle)
        )
      )
    }

    await logRequestActivity({
      requestId: req.id,
      eventName: req.eventName,
      organization: req.organization,
      action: 'taken',
      actorName: formatActorLabel(member),
      details: [`Photographers: ${photographerCount}/${photographersNeeded}`],
    })
  }

  return {
    ok: true,
    slotId,
    requestId,
    photographerCount,
    photographersNeeded,
  }
}
