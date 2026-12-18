import { and, eq, isNull, sql } from 'drizzle-orm'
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
  normalizeTelegramUsername,
} from './eligibility'

export type SwapActionResult =
  { ok: true; message: string } | { ok: false; message: string }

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
    .select({
      assignment: requestAssignment,
      request: photoRequest,
      requesterName: user.name,
      requesterFirstName: user.firstName,
      requesterLastName: user.lastName,
      requesterTelegramUsername: user.telegramUsername,
    })
    .from(requestAssignment)
    .innerJoin(photoRequest, eq(requestAssignment.requestId, photoRequest.id))
    .innerJoin(user, eq(requestAssignment.photographerUserId, user.id))
    .where(
      and(
        eq(requestAssignment.id, input.assignmentId),
        eq(requestAssignment.photographerUserId, input.requesterUserId)
      )
    )
    .limit(1)
    .then((rows) => rows[0])

  if (!row) {
    return { ok: false, message: 'Assignment not found.' }
  }
  if (row.assignment.status !== 'assigned') {
    return { ok: false, message: 'Only active assignments can be swapped.' }
  }
  if (row.request.cancelledAt) {
    return { ok: false, message: 'This request has been cancelled.' }
  }
  if (row.assignment.replacementToUserId) {
    return {
      ok: false,
      message:
        'There is already a pending swap for this assignment. Cancel it first to propose someone else.',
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
      message: 'You cannot swap an assignment with yourself.',
    }
  }
  if (!isEligiblePhotographer(target)) {
    return {
      ok: false,
      message: 'The selected member is not an active, unbanned club member.',
    }
  }

  const alreadyOnRequest = await database
    .select({ id: requestAssignment.id })
    .from(requestAssignment)
    .where(
      and(
        eq(requestAssignment.requestId, row.request.id),
        eq(requestAssignment.photographerUserId, target.id),
        eq(requestAssignment.status, 'assigned')
      )
    )
    .limit(1)
    .then((rows) => rows[0])

  if (alreadyOnRequest) {
    return {
      ok: false,
      message: 'That member is already assigned to this request.',
    }
  }

  const updated = await database
    .update(requestAssignment)
    .set({
      replacementToUserId: target.id,
      replacementRequestedAt: new Date(),
    })
    .where(
      and(
        eq(requestAssignment.id, input.assignmentId),
        eq(requestAssignment.photographerUserId, input.requesterUserId),
        eq(requestAssignment.status, 'assigned'),
        isNull(requestAssignment.replacementToUserId)
      )
    )
    .returning({ id: requestAssignment.id })
    .get()

  if (!updated) {
    return {
      ok: false,
      message: 'Could not create swap request. Please refresh and try again.',
    }
  }

  const requesterHandle = formatPhotographerHandle({
    name: row.requesterName,
    firstName: row.requesterFirstName,
    lastName: row.requesterLastName,
    telegramUsername: row.requesterTelegramUsername,
  })
  const targetHandle = formatPhotographerHandle(target)
  const effectiveDeadline =
    row.assignment.deadline ?? row.request.defaultDeadline

  await notifyMemberMessage(
    env,
    target.telegramChatId,
    [
      `🔄 <b>Swap Request — Request #${row.request.id}</b>`,
      '',
      `${escapeHtml(requesterHandle)} wants to hand over their assignment to you:`,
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
              callback_data: `aswap:accept:${row.assignment.id}`,
            },
            {
              text: '❌ Decline',
              callback_data: `aswap:decline:${row.assignment.id}`,
            },
          ],
        ],
      },
    }
  )

  return {
    ok: true,
    message: `Swap request sent to ${targetHandle}. They can accept or decline it in the bot or on the website.`,
  }
}

export async function cancelAssignmentSwap(
  env: RequestNotificationEnv,
  input: {
    assignmentId: number
    requesterUserId: string
  }
): Promise<SwapActionResult> {
  const database = db(env.meriksirat_d1)
  const existing = await database
    .select({
      assignment: requestAssignment,
      request: photoRequest,
    })
    .from(requestAssignment)
    .innerJoin(photoRequest, eq(requestAssignment.requestId, photoRequest.id))
    .where(
      and(
        eq(requestAssignment.id, input.assignmentId),
        eq(requestAssignment.photographerUserId, input.requesterUserId),
        eq(requestAssignment.status, 'assigned')
      )
    )
    .limit(1)
    .then((rows) => rows[0])

  if (!existing || !existing.assignment.replacementToUserId) {
    return { ok: false, message: 'No pending swap request to cancel.' }
  }

  const prevTargetId = existing.assignment.replacementToUserId
  const updated = await database
    .update(requestAssignment)
    .set({
      replacementToUserId: null,
      replacementRequestedAt: null,
    })
    .where(
      and(
        eq(requestAssignment.id, input.assignmentId),
        eq(requestAssignment.photographerUserId, input.requesterUserId),
        eq(requestAssignment.status, 'assigned'),
        eq(requestAssignment.replacementToUserId, prevTargetId)
      )
    )
    .returning({ id: requestAssignment.id })
    .get()

  if (!updated) {
    return { ok: false, message: 'Swap request was already resolved.' }
  }

  const prevTarget = await database
    .select({ telegramChatId: user.telegramChatId })
    .from(user)
    .where(eq(user.id, prevTargetId))
    .limit(1)
    .then((rows) => rows[0])

  await notifyMemberMessage(
    env,
    prevTarget?.telegramChatId,
    `The swap offer for <b>Request #${existing.request.id}</b> (${escapeHtml(existing.request.eventName)}) was cancelled.`
  )

  return { ok: true, message: 'Pending swap request cancelled.' }
}

export async function respondToAssignmentSwap(
  env: RequestNotificationEnv,
  input: {
    assignmentId: number
    targetUserId: string
    accept: boolean
  }
): Promise<SwapActionResult> {
  const database = db(env.meriksirat_d1)
  const row = await database
    .select({
      assignment: requestAssignment,
      request: photoRequest,
      requesterChatId: user.telegramChatId,
      requesterName: user.name,
      requesterFirstName: user.firstName,
      requesterLastName: user.lastName,
      requesterTelegramUsername: user.telegramUsername,
    })
    .from(requestAssignment)
    .innerJoin(photoRequest, eq(requestAssignment.requestId, photoRequest.id))
    .innerJoin(user, eq(requestAssignment.photographerUserId, user.id))
    .where(
      and(
        eq(requestAssignment.id, input.assignmentId),
        eq(requestAssignment.status, 'assigned'),
        eq(requestAssignment.replacementToUserId, input.targetUserId)
      )
    )
    .limit(1)
    .then((rows) => rows[0])

  if (!row) {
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

  const targetHandle = formatPhotographerHandle(target)

  if (!input.accept) {
    const cleared = await database
      .update(requestAssignment)
      .set({
        replacementToUserId: null,
        replacementRequestedAt: null,
      })
      .where(
        and(
          eq(requestAssignment.id, input.assignmentId),
          eq(requestAssignment.status, 'assigned'),
          eq(requestAssignment.replacementToUserId, input.targetUserId)
        )
      )
      .returning({ id: requestAssignment.id })
      .get()

    if (!cleared) {
      return { ok: false, message: 'This swap offer is no longer available.' }
    }

    await notifyMemberMessage(
      env,
      row.requesterChatId,
      `${escapeHtml(targetHandle)} declined your swap offer for <b>Request #${row.request.id}</b> (${escapeHtml(row.request.eventName)}).`
    )

    return { ok: true, message: 'Swap offer declined.' }
  }

  if (row.request.cancelledAt) {
    return { ok: false, message: 'This request has been cancelled.' }
  }
  if (!isEligiblePhotographer(target)) {
    return {
      ok: false,
      message: 'Only active, unbanned club members can accept an assignment.',
    }
  }

  const alreadyOnRequest = await database
    .select({ id: requestAssignment.id })
    .from(requestAssignment)
    .where(
      and(
        eq(requestAssignment.requestId, row.request.id),
        eq(requestAssignment.photographerUserId, target.id),
        eq(requestAssignment.status, 'assigned')
      )
    )
    .limit(1)
    .then((rows) => rows[0])

  if (alreadyOnRequest) {
    return {
      ok: false,
      message: 'You are already assigned to this request.',
    }
  }

  const nowMs = Date.now()
  const deadlineMs = row.assignment.deadline
    ? row.assignment.deadline.getTime()
    : null

  try {
    const [updateRes, insertRes] = await env.meriksirat_d1.batch([
      env.meriksirat_d1
        .prepare(
          `UPDATE request_assignment
           SET status = 'replaced',
               replacement_to_user_id = NULL,
               replacement_requested_at = NULL
           WHERE id = ?
             AND status = 'assigned'
             AND replacement_to_user_id = ?`
        )
        .bind(input.assignmentId, target.id),
      env.meriksirat_d1
        .prepare(
          `INSERT INTO request_assignment (request_id, photographer_user_id, status, deadline, assigned_at)
           SELECT pr.id, ?, 'assigned', ?, ?
           FROM photo_request pr
           WHERE pr.id = ?
             AND pr.cancelled_at IS NULL
             AND EXISTS (
               SELECT 1 FROM request_assignment old_ra
               WHERE old_ra.id = ? AND old_ra.status = 'replaced'
             )
             AND (
               SELECT COUNT(*)
               FROM request_assignment ra
               WHERE ra.request_id = pr.id AND ra.status = 'assigned'
             ) < pr.photographers_needed`
        )
        .bind(target.id, deadlineMs, nowMs, row.request.id, input.assignmentId),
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
        message: 'You are already assigned to this request.',
      }
    }
    throw error
  }

  await syncRequestGroupCard(env, row.request.id)

  const requesterHandle = formatPhotographerHandle({
    name: row.requesterName,
    firstName: row.requesterFirstName,
    lastName: row.requesterLastName,
    telegramUsername: row.requesterTelegramUsername,
  })
  const effectiveDeadline =
    row.assignment.deadline ?? row.request.defaultDeadline

  await notifyMemberMessage(
    env,
    row.requesterChatId,
    `✅ ${escapeHtml(targetHandle)} accepted your swap for <b>Request #${row.request.id}</b> (${escapeHtml(row.request.eventName)}). You are no longer assigned.`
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

  return {
    ok: true,
    message: `Swap accepted! You are now assigned to Request #${row.request.id}.`,
  }
}
