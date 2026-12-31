import { and, eq, isNull, sql } from 'drizzle-orm'
import { db } from '@/db'
import { photoRequest, requestPhotographer, user } from '@/db/schema'
import { formatDate } from '@/lib/format'
import { escapeHtml } from '@/lib/telegram/log-format'
import { logRequestActivity } from '@/lib/telegram/logging'
import { formatUserDisplayName } from '@/lib/utils'
import {
  formatPhotographerHandle,
  notifyCustomerMessage,
  notifyMemberMessage,
  syncRequestGroupCard,
  type RequestNotificationEnv,
} from './card-sync'
import {
  isEligiblePhotographer,
  normalizeTelegramUsername,
} from './eligibility'
import { isRequestOpen } from './status'

export type SwapActionResult =
  { ok: true; message: string } | { ok: false; message: string }

const openParentRequest = sql`exists (
  select 1 from photo_request r
  where r.id = ${requestPhotographer.requestId}
    and r.cancelled_at is null
    and r.completed_at is null
    and r.rejected_at is null
)`

function formatActorLabel(u: {
  name?: string | null
  firstName?: string | null
  lastName?: string | null
  telegramUsername?: string | null
}): string {
  const display = formatUserDisplayName(u)
  const clean = u.telegramUsername?.replace(/^@/, '').trim()
  return clean ? `${display} (@${clean})` : display
}

async function findEligibleTargetMember(
  d1: D1Database,
  lookup: { targetUserId?: string; targetUsername?: string }
) {
  const database = db(d1)
  if (lookup.targetUserId) {
    return await database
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
      .where(eq(user.id, lookup.targetUserId))
      .limit(1)
      .then((rows) => rows[0])
  }

  const normalized = normalizeTelegramUsername(lookup.targetUsername ?? '')
  if (!normalized) return undefined

  return await database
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
    .where(sql`lower(ltrim(${user.telegramUsername}, '@')) = ${normalized}`)
    .limit(1)
    .then((rows) => rows[0])
}

export async function proposePhotographerSwap(
  env: RequestNotificationEnv,
  input: {
    slotId: number
    requesterUserId: string
    targetUserId?: string
    targetUsername?: string
  }
): Promise<SwapActionResult> {
  const database = db(env.meriksirat_d1)
  const row = await database
    .select({
      slot: requestPhotographer,
      request: photoRequest,
      requesterName: user.name,
      requesterFirstName: user.firstName,
      requesterLastName: user.lastName,
      requesterTelegramUsername: user.telegramUsername,
    })
    .from(requestPhotographer)
    .innerJoin(photoRequest, eq(requestPhotographer.requestId, photoRequest.id))
    .innerJoin(user, eq(requestPhotographer.photographerUserId, user.id))
    .where(
      and(
        eq(requestPhotographer.id, input.slotId),
        eq(requestPhotographer.photographerUserId, input.requesterUserId)
      )
    )
    .limit(1)
    .then((rows) => rows[0])

  if (!row) {
    return { ok: false, message: 'Photographer slot not found.' }
  }
  if (row.slot.status !== 'assigned') {
    return {
      ok: false,
      message: 'Only active photographer slots can be swapped.',
    }
  }
  if (!isRequestOpen(row.request)) {
    return { ok: false, message: 'Closed requests cannot be swapped.' }
  }
  if (row.slot.replacementToUserId) {
    return {
      ok: false,
      message:
        'There is already a pending swap for this request. Cancel it first to propose someone else.',
    }
  }

  const target = await findEligibleTargetMember(env.meriksirat_d1, {
    targetUserId: input.targetUserId,
    targetUsername: input.targetUsername,
  })
  if (!target) {
    return {
      ok: false,
      message:
        'Could not find a linked club member with that username. Make sure they have linked their Telegram account.',
    }
  }
  if (target.id === input.requesterUserId) {
    return {
      ok: false,
      message: 'You cannot swap a slot with yourself.',
    }
  }
  if (!isEligiblePhotographer(target)) {
    return {
      ok: false,
      message: 'The selected member is not an active, unbanned club member.',
    }
  }

  const alreadyOnRequest = await database
    .select({ id: requestPhotographer.id })
    .from(requestPhotographer)
    .where(
      and(
        eq(requestPhotographer.requestId, row.request.id),
        eq(requestPhotographer.photographerUserId, target.id),
        eq(requestPhotographer.status, 'assigned')
      )
    )
    .limit(1)
    .then((rows) => rows[0])

  if (alreadyOnRequest) {
    return {
      ok: false,
      message: 'That member is already a photographer on this request.',
    }
  }

  const updated = await database
    .update(requestPhotographer)
    .set({
      replacementToUserId: target.id,
      replacementRequestedAt: new Date(),
    })
    .where(
      and(
        eq(requestPhotographer.id, input.slotId),
        eq(requestPhotographer.photographerUserId, input.requesterUserId),
        eq(requestPhotographer.status, 'assigned'),
        isNull(requestPhotographer.replacementToUserId),
        openParentRequest
      )
    )
    .returning({ id: requestPhotographer.id })
    .get()

  if (!updated) {
    return {
      ok: false,
      message: 'Could not create swap offer. Please refresh and try again.',
    }
  }

  const requesterUser = {
    name: row.requesterName,
    firstName: row.requesterFirstName,
    lastName: row.requesterLastName,
    telegramUsername: row.requesterTelegramUsername,
  }
  const requesterHandle = formatPhotographerHandle(requesterUser)
  const targetHandle = formatPhotographerHandle(target)
  const effectiveDeadline = row.slot.deadline ?? row.request.defaultDeadline

  await notifyMemberMessage(
    env,
    target.telegramChatId,
    [
      `🔄 <b>Swap Offer — Request #${row.request.id}</b>`,
      '',
      `${escapeHtml(requesterHandle)} wants to hand over their photographer slot to you:`,
      '',
      escapeHtml(row.request.eventName),
      escapeHtml(row.request.organization),
      `${escapeHtml(formatDate(row.request.eventDate))} | ${escapeHtml(row.request.eventTime)}`,
      escapeHtml(row.request.location),
      `⏳ Deadline: ${escapeHtml(formatDate(effectiveDeadline))}`,
    ].join('\n'),
    {
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: '✅ Accept Swap',
              callback_data: `pswap:accept:${row.slot.id}`,
            },
            {
              text: '❌ Decline',
              callback_data: `pswap:decline:${row.slot.id}`,
            },
          ],
        ],
      },
    }
  )

  await logRequestActivity({
    requestId: row.request.id,
    eventName: row.request.eventName,
    organization: row.request.organization,
    action: 'swap_offered',
    actorName: formatActorLabel(requesterUser),
    details: [`Swap: ${requesterHandle} → ${targetHandle}`],
  })

  return {
    ok: true,
    message: `Swap offer sent to ${targetHandle}. They can accept or decline it in the bot or on the website.`,
  }
}

export async function cancelPhotographerSwap(
  env: RequestNotificationEnv,
  input: {
    slotId: number
    requesterUserId: string
  }
): Promise<SwapActionResult> {
  const database = db(env.meriksirat_d1)
  const existing = await database
    .select({
      slot: requestPhotographer,
      request: photoRequest,
      requesterName: user.name,
      requesterFirstName: user.firstName,
      requesterLastName: user.lastName,
      requesterTelegramUsername: user.telegramUsername,
    })
    .from(requestPhotographer)
    .innerJoin(photoRequest, eq(requestPhotographer.requestId, photoRequest.id))
    .innerJoin(user, eq(requestPhotographer.photographerUserId, user.id))
    .where(
      and(
        eq(requestPhotographer.id, input.slotId),
        eq(requestPhotographer.photographerUserId, input.requesterUserId),
        eq(requestPhotographer.status, 'assigned')
      )
    )
    .limit(1)
    .then((rows) => rows[0])

  if (!existing || !existing.slot.replacementToUserId) {
    return { ok: false, message: 'No pending swap offer to cancel.' }
  }
  if (!isRequestOpen(existing.request)) {
    return { ok: false, message: 'Closed requests cannot be swapped.' }
  }

  const prevTargetId = existing.slot.replacementToUserId
  const updated = await database
    .update(requestPhotographer)
    .set({
      replacementToUserId: null,
      replacementRequestedAt: null,
    })
    .where(
      and(
        eq(requestPhotographer.id, input.slotId),
        eq(requestPhotographer.photographerUserId, input.requesterUserId),
        eq(requestPhotographer.status, 'assigned'),
        eq(requestPhotographer.replacementToUserId, prevTargetId),
        openParentRequest
      )
    )
    .returning({ id: requestPhotographer.id })
    .get()

  if (!updated) {
    return { ok: false, message: 'Swap offer was already resolved.' }
  }

  const prevTarget = await database
    .select({
      name: user.name,
      firstName: user.firstName,
      lastName: user.lastName,
      telegramUsername: user.telegramUsername,
      telegramChatId: user.telegramChatId,
    })
    .from(user)
    .where(eq(user.id, prevTargetId))
    .limit(1)
    .then((rows) => rows[0])

  await notifyMemberMessage(
    env,
    prevTarget?.telegramChatId,
    `The swap offer for <b>Request #${existing.request.id}</b> (${escapeHtml(existing.request.eventName)}) was cancelled.`
  )

  const requesterUser = {
    name: existing.requesterName,
    firstName: existing.requesterFirstName,
    lastName: existing.requesterLastName,
    telegramUsername: existing.requesterTelegramUsername,
  }
  await logRequestActivity({
    requestId: existing.request.id,
    eventName: existing.request.eventName,
    organization: existing.request.organization,
    action: 'swap_cancelled',
    actorName: formatActorLabel(requesterUser),
    details: prevTarget
      ? [`Cancelled offer to ${formatPhotographerHandle(prevTarget)}`]
      : undefined,
  })

  return { ok: true, message: 'Pending swap offer cancelled.' }
}

export async function respondToPhotographerSwap(
  env: RequestNotificationEnv,
  input: {
    slotId: number
    targetUserId: string
    accept: boolean
  }
): Promise<SwapActionResult> {
  const database = db(env.meriksirat_d1)
  const row = await database
    .select({
      slot: requestPhotographer,
      request: photoRequest,
      requesterChatId: user.telegramChatId,
      requesterName: user.name,
      requesterFirstName: user.firstName,
      requesterLastName: user.lastName,
      requesterTelegramUsername: user.telegramUsername,
    })
    .from(requestPhotographer)
    .innerJoin(photoRequest, eq(requestPhotographer.requestId, photoRequest.id))
    .innerJoin(user, eq(requestPhotographer.photographerUserId, user.id))
    .where(
      and(
        eq(requestPhotographer.id, input.slotId),
        eq(requestPhotographer.status, 'assigned'),
        eq(requestPhotographer.replacementToUserId, input.targetUserId)
      )
    )
    .limit(1)
    .then((rows) => rows[0])

  if (!row || !isRequestOpen(row.request)) {
    return {
      ok: false,
      message: 'This swap offer is no longer available.',
    }
  }

  const target = await database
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
    .where(eq(user.id, input.targetUserId))
    .limit(1)
    .then((rows) => rows[0])

  if (!target) {
    return { ok: false, message: 'Member account not found.' }
  }

  const requesterUser = {
    name: row.requesterName,
    firstName: row.requesterFirstName,
    lastName: row.requesterLastName,
    telegramUsername: row.requesterTelegramUsername,
  }
  const requesterHandle = formatPhotographerHandle(requesterUser)
  const targetHandle = formatPhotographerHandle(target)

  if (!input.accept) {
    const cleared = await database
      .update(requestPhotographer)
      .set({
        replacementToUserId: null,
        replacementRequestedAt: null,
      })
      .where(
        and(
          eq(requestPhotographer.id, input.slotId),
          eq(requestPhotographer.status, 'assigned'),
          eq(requestPhotographer.replacementToUserId, input.targetUserId),
          openParentRequest
        )
      )
      .returning({ id: requestPhotographer.id })
      .get()

    if (!cleared) {
      return { ok: false, message: 'This swap offer is no longer available.' }
    }

    await notifyMemberMessage(
      env,
      row.requesterChatId,
      `${escapeHtml(targetHandle)} declined your swap offer for <b>Request #${row.request.id}</b> (${escapeHtml(row.request.eventName)}).`
    )

    await logRequestActivity({
      requestId: row.request.id,
      eventName: row.request.eventName,
      organization: row.request.organization,
      action: 'swap_declined',
      actorName: formatActorLabel(target),
      details: [`Declined offer from ${requesterHandle}`],
    })

    return { ok: true, message: 'Swap offer declined.' }
  }

  if (!isEligiblePhotographer(target)) {
    return {
      ok: false,
      message: 'Only active, unbanned club members can accept a swap.',
    }
  }

  const alreadyOnRequest = await database
    .select({ id: requestPhotographer.id })
    .from(requestPhotographer)
    .where(
      and(
        eq(requestPhotographer.requestId, row.request.id),
        eq(requestPhotographer.photographerUserId, target.id),
        eq(requestPhotographer.status, 'assigned')
      )
    )
    .limit(1)
    .then((rows) => rows[0])

  if (alreadyOnRequest) {
    return {
      ok: false,
      message: 'You are already a photographer on this request.',
    }
  }

  const nowMs = Date.now()
  const deadlineMs = row.slot.deadline ? row.slot.deadline.getTime() : null

  try {
    const [updateRes, insertRes] = await env.meriksirat_d1.batch([
      env.meriksirat_d1
        .prepare(
          `UPDATE request_photographer
           SET status = 'replaced',
               replacement_to_user_id = NULL,
               replacement_requested_at = NULL
           WHERE id = ?
             AND status = 'assigned'
             AND replacement_to_user_id = ?
             AND EXISTS (
               SELECT 1 FROM photo_request pr
               WHERE pr.id = request_photographer.request_id
                 AND pr.cancelled_at IS NULL
                 AND pr.completed_at IS NULL
                 AND pr.rejected_at IS NULL
             )`
        )
        .bind(input.slotId, target.id),
      env.meriksirat_d1
        .prepare(
          `INSERT INTO request_photographer (request_id, photographer_user_id, status, deadline, assigned_at)
           SELECT pr.id, ?, 'assigned', ?, ?
           FROM photo_request pr
           WHERE pr.id = ?
             AND pr.cancelled_at IS NULL
             AND pr.completed_at IS NULL
             AND pr.rejected_at IS NULL
             AND EXISTS (
               SELECT 1 FROM request_photographer old_rp
               WHERE old_rp.id = ? AND old_rp.status = 'replaced'
             )
             AND (
               SELECT COUNT(*)
               FROM request_photographer rp
               WHERE rp.request_id = pr.id AND rp.status = 'assigned'
             ) < pr.photographers_needed`
        )
        .bind(target.id, deadlineMs, nowMs, row.request.id, input.slotId),
    ])

    const updatedCount = updateRes.meta?.changes ?? 0
    const insertedCount = insertRes.meta?.changes ?? 0

    if (updatedCount === 0 || insertedCount === 0) {
      return {
        ok: false,
        message: 'Could not complete swap — the request or offer changed.',
      }
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (msg.includes('UNIQUE constraint failed')) {
      return {
        ok: false,
        message: 'You are already a photographer on this request.',
      }
    }
    throw error
  }

  await syncRequestGroupCard(env, row.request.id)

  const effectiveDeadline = row.slot.deadline ?? row.request.defaultDeadline

  await notifyMemberMessage(
    env,
    row.requesterChatId,
    `✅ ${escapeHtml(targetHandle)} accepted your swap for <b>Request #${row.request.id}</b> (${escapeHtml(row.request.eventName)}). You are no longer a photographer on this request.`
  )

  await notifyMemberMessage(
    env,
    target.telegramChatId,
    [
      `✅ <b>Swap complete — Request #${row.request.id}</b>`,
      '',
      `You replaced ${escapeHtml(requesterHandle)} on <b>${escapeHtml(row.request.eventName)}</b>.`,
      `📅 ${escapeHtml(formatDate(row.request.eventDate))} | ${escapeHtml(row.request.eventTime)}`,
      `⏳ Deadline: ${escapeHtml(formatDate(effectiveDeadline))}`,
    ].join('\n')
  )

  await notifyCustomerMessage(
    env,
    row.request.customerTelegramChatId,
    `🔄 <b>Photographer update on Request #${row.request.id}</b>\n\n${escapeHtml(targetHandle)} has replaced ${escapeHtml(requesterHandle)} for <b>${escapeHtml(row.request.eventName)}</b>.`
  )

  await logRequestActivity({
    requestId: row.request.id,
    eventName: row.request.eventName,
    organization: row.request.organization,
    action: 'swap_accepted',
    actorName: formatActorLabel(target),
    details: [`Swap: ${requesterHandle} → ${targetHandle}`],
  })

  return {
    ok: true,
    message: `Swap accepted! You are now a photographer on Request #${row.request.id}.`,
  }
}
