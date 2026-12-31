import { and, desc, eq, isNull } from 'drizzle-orm'
import { db } from '@/db'
import { photoRequest, requestPhotographer, user } from '@/db/schema'
import {
  loadPhotographerHandlesByRequestIds,
  notifyMemberMessage,
} from '@/lib/requests/card-sync'
import {
  formatCustomerRequestDetail,
  formatCustomerRequestListLine,
  formatRequestCard,
  requestCardReplyMarkup,
} from '@/lib/requests/format'
import {
  canCancelPhotoRequest,
  derivePhotoRequestStatus,
} from '@/lib/requests/status'
import { TelegramAPI } from '../api'
import { escapeHtml } from '../log-format'
import { logRequestActivity } from '../logging'
import type { InlineKeyboardButton, InlineKeyboardMarkup } from '../types'
import type { CustomerBotContext } from './context'
import { customerBackToMenuMarkup, customerMainMenuMarkup } from './menu'
import { setCustomerSession } from './session'

const PAGE_SIZE = 5

type PhotoRequestRow = typeof photoRequest.$inferSelect

function statusForRow(row: PhotoRequestRow, activePhotographerCount = 0) {
  return derivePhotoRequestStatus({
    cancelledAt: row.cancelledAt,
    completedAt: row.completedAt,
    rejectedAt: row.rejectedAt,
    photographersNeeded: row.photographersNeeded,
    activePhotographerCount,
  })
}

function formatCustomerActorLabel(row: PhotoRequestRow): string {
  const clean = row.customerTelegramUsername?.replace(/^@/, '').trim()
  return clean ? `${row.customerName} (@${clean})` : row.customerName
}

function buildListView(
  rows: PhotoRequestRow[],
  photographersByRequest: Map<number, string[]>,
  page: number
): {
  text: string
  replyMarkup: InlineKeyboardMarkup
} {
  if (rows.length === 0) {
    return {
      text: 'You have not submitted any photography requests yet.\n\nSelect <b>📸 New Request</b> to submit one.',
      replyMarkup: { inline_keyboard: [] },
    }
  }

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const safePage = Math.max(0, Math.min(page, totalPages - 1))
  const slice = rows.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE)

  const lines = [
    `<b>📋 My Requests</b> (${rows.length} total, page ${safePage + 1}/${totalPages})`,
    '',
    ...slice.map((row) =>
      formatCustomerRequestListLine(
        row,
        statusForRow(row, photographersByRequest.get(row.id)?.length ?? 0)
      )
    ),
    '',
    'Select a request below to view details or cancel.',
  ]

  const keyboard: InlineKeyboardButton[][] = slice.map((row) => [
    {
      text: `#${row.id} — ${row.eventName.slice(0, 36)}`,
      callback_data: `creq:view:${row.id}:${safePage}`,
    },
  ])

  if (totalPages > 1) {
    const navRow: InlineKeyboardButton[] = []
    if (safePage > 0) {
      navRow.push({
        text: '⬅️ Previous',
        callback_data: `creq:list:${safePage - 1}`,
      })
    }
    if (safePage < totalPages - 1) {
      navRow.push({
        text: 'Next ➡️',
        callback_data: `creq:list:${safePage + 1}`,
      })
    }
    keyboard.push(navRow)
  }

  return {
    text: lines.join('\n'),
    replyMarkup: { inline_keyboard: keyboard },
  }
}

function buildDetailMarkup(
  row: PhotoRequestRow,
  page: number,
  activePhotographerCount = 0
): InlineKeyboardMarkup {
  const status = statusForRow(row, activePhotographerCount)
  const rows: InlineKeyboardButton[][] = []
  const actions: InlineKeyboardButton[] = []

  if (canCancelPhotoRequest(status)) {
    actions.push({
      text: '❌ Cancel Request',
      callback_data: `creq:cancel_ask:${row.id}:${page}`,
    })
    actions.push({
      text: '💬 Message NU Image',
      callback_data: `creq:contact:${row.id}`,
    })
  }
  if (actions.length > 0) rows.push(actions)
  rows.push([{ text: '⬅️ Back to list', callback_data: `creq:list:${page}` }])
  return { inline_keyboard: rows }
}

async function fetchCustomerRequests(
  d1: D1Database,
  chatId: string
): Promise<PhotoRequestRow[]> {
  return await db(d1)
    .select()
    .from(photoRequest)
    .where(eq(photoRequest.customerTelegramChatId, chatId))
    .orderBy(desc(photoRequest.createdAt), desc(photoRequest.id))
}

async function fetchOwnedRequest(
  d1: D1Database,
  chatId: string,
  requestId: number
): Promise<PhotoRequestRow | null> {
  const row = await db(d1)
    .select()
    .from(photoRequest)
    .where(
      and(
        eq(photoRequest.id, requestId),
        eq(photoRequest.customerTelegramChatId, chatId)
      )
    )
    .limit(1)
    .then((rows) => rows[0])
  return row ?? null
}

export async function showMyRequests(
  ctx: CustomerBotContext,
  page = 0
): Promise<void> {
  if (!ctx.chat) return
  const chatId = String(ctx.chat.id)
  const d1 = ctx.env.meriksirat_d1 as D1Database
  const rows = await fetchCustomerRequests(d1, chatId)
  const photographersByRequest = await loadPhotographerHandlesByRequestIds(
    d1,
    rows.map((r) => r.id)
  )
  const view = buildListView(rows, photographersByRequest, page)

  if (rows.length === 0) {
    await ctx.reply(view.text, {
      parse_mode: 'HTML',
      ...customerMainMenuMarkup(),
    })
    return
  }

  await ctx.reply(view.text, {
    parse_mode: 'HTML',
    reply_markup: view.replyMarkup,
  })
}

async function cancelOwnedRequest(
  ctx: CustomerBotContext,
  chatId: string,
  requestId: number
): Promise<{
  ok: boolean
  reason?: string
  row?: PhotoRequestRow
}> {
  const d1 = ctx.env.meriksirat_d1 as D1Database
  const database = db(d1)
  const existing = await fetchOwnedRequest(d1, chatId, requestId)
  if (!existing) {
    return { ok: false, reason: 'Request not found.' }
  }

  const status = statusForRow(existing)
  if (!canCancelPhotoRequest(status)) {
    return {
      ok: false,
      reason:
        status === 'cancelled'
          ? 'This request is already cancelled.'
          : status === 'completed'
            ? 'Completed requests can no longer be cancelled.'
            : 'Rejected requests can no longer be cancelled.',
      row: existing,
    }
  }

  const updated = await database
    .update(photoRequest)
    .set({
      cancelledAt: new Date(),
      cancelledBy: 'customer',
    })
    .where(
      and(
        eq(photoRequest.id, requestId),
        eq(photoRequest.customerTelegramChatId, chatId),
        isNull(photoRequest.cancelledAt),
        isNull(photoRequest.completedAt),
        isNull(photoRequest.rejectedAt)
      )
    )
    .returning()
    .get()

  if (!updated) {
    const latest = await fetchOwnedRequest(d1, chatId, requestId)
    return {
      ok: false,
      reason: 'This request can no longer be cancelled.',
      row: latest ?? existing,
    }
  }

  const affectedPhotographers = await database
    .select({
      telegramChatId: user.telegramChatId,
    })
    .from(requestPhotographer)
    .innerJoin(user, eq(requestPhotographer.photographerUserId, user.id))
    .where(
      and(
        eq(requestPhotographer.requestId, requestId),
        eq(requestPhotographer.status, 'assigned')
      )
    )

  await database
    .update(requestPhotographer)
    .set({
      status: 'cancelled',
      replacementToUserId: null,
      replacementRequestedAt: null,
    })
    .where(
      and(
        eq(requestPhotographer.requestId, requestId),
        eq(requestPhotographer.status, 'assigned')
      )
    )

  for (const photographer of affectedPhotographers) {
    await notifyMemberMessage(
      ctx.env,
      photographer.telegramChatId,
      `❌ <b>Request #${updated.id} was cancelled by the client</b>\n\n${escapeHtml(updated.eventName)}\nYour photographer slot has been cancelled.`
    )
  }

  if (
    updated.groupChatId &&
    updated.groupMessageId &&
    ctx.env.TELEGRAM_MEMBER_BOT_TOKEN
  ) {
    const memberApi = new TelegramAPI(ctx.env.TELEGRAM_MEMBER_BOT_TOKEN)
    await memberApi
      .editMessageText(
        updated.groupChatId,
        updated.groupMessageId,
        formatRequestCard(updated, 'cancelled'),
        {
          parse_mode: 'HTML',
          disable_web_page_preview: true,
          reply_markup: requestCardReplyMarkup(updated.id, 'cancelled'),
        }
      )
      .catch((error) => {
        console.warn('Failed to update cancelled request card in group:', error)
      })

    await memberApi
      .sendMessage(
        updated.groupChatId,
        `Request #${updated.id} (<b>${escapeHtml(updated.eventName)}</b>) was cancelled by the client.`,
        {
          parse_mode: 'HTML',
          reply_parameters: {
            message_id: Number(updated.groupMessageId),
            allow_sending_without_reply: true,
          },
        }
      )
      .catch((error) => {
        console.warn('Failed to post cancellation notice to group:', error)
      })
  }

  await logRequestActivity({
    requestId: updated.id,
    eventName: updated.eventName,
    organization: updated.organization,
    action: 'cancelled',
    actorName: formatCustomerActorLabel(updated),
  })

  return { ok: true, row: updated }
}

export async function handleMyRequestsCallback(
  ctx: CustomerBotContext,
  data: string
): Promise<boolean> {
  const cb = ctx.callbackQuery
  const msg = cb?.message
  if (!cb || !msg || !data.startsWith('creq:')) return false

  const chatId = String(msg.chat.id)
  const parts = data.split(':')
  const action = parts[1]
  const d1 = ctx.env.meriksirat_d1 as D1Database

  if (action === 'list') {
    const page = Number.parseInt(parts[2] ?? '0', 10) || 0
    const rows = await fetchCustomerRequests(d1, chatId)
    const photographersByRequest = await loadPhotographerHandlesByRequestIds(
      d1,
      rows.map((r) => r.id)
    )
    const view = buildListView(rows, photographersByRequest, page)
    await ctx.telegram.editMessageText(chatId, msg.message_id, view.text, {
      parse_mode: 'HTML',
      reply_markup: view.replyMarkup,
    })
    await ctx.telegram.answerCallbackQuery(cb.id)
    return true
  }

  if (action === 'view') {
    const requestId = Number.parseInt(parts[2] ?? '', 10)
    const page = Number.parseInt(parts[3] ?? '0', 10) || 0
    const row = Number.isInteger(requestId)
      ? await fetchOwnedRequest(d1, chatId, requestId)
      : null
    if (!row) {
      await ctx.telegram.answerCallbackQuery(cb.id, {
        text: 'Request not found.',
        show_alert: true,
      })
      return true
    }
    const photographerHandles =
      (await loadPhotographerHandlesByRequestIds(d1, [row.id])).get(row.id) ??
      []
    const status = statusForRow(row, photographerHandles.length)
    await ctx.telegram.editMessageText(
      chatId,
      msg.message_id,
      formatCustomerRequestDetail(row, status, photographerHandles),
      {
        parse_mode: 'HTML',
        reply_markup: buildDetailMarkup(row, page, photographerHandles.length),
      }
    )
    await ctx.telegram.answerCallbackQuery(cb.id)
    return true
  }

  if (action === 'cancel_ask') {
    const requestId = Number.parseInt(parts[2] ?? '', 10)
    const page = Number.parseInt(parts[3] ?? '0', 10) || 0
    const row = Number.isInteger(requestId)
      ? await fetchOwnedRequest(d1, chatId, requestId)
      : null
    if (!row) {
      await ctx.telegram.answerCallbackQuery(cb.id, {
        text: 'Request not found.',
        show_alert: true,
      })
      return true
    }
    const status = statusForRow(row)
    if (!canCancelPhotoRequest(status)) {
      await ctx.telegram.answerCallbackQuery(cb.id, {
        text: 'This request cannot be cancelled.',
        show_alert: true,
      })
      return true
    }

    await ctx.telegram.editMessageText(
      chatId,
      msg.message_id,
      [
        `<b>Cancel Request #${row.id}?</b>`,
        '',
        `Event: ${escapeHtml(row.eventName)}`,
        '',
        'Are you sure you want to cancel this photography request?',
      ].join('\n'),
      {
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: '✅ Confirm cancellation',
                callback_data: `creq:cancel_yes:${row.id}:${page}`,
              },
              {
                text: '↩️ Keep request',
                callback_data: `creq:view:${row.id}:${page}`,
              },
            ],
          ],
        },
      }
    )
    await ctx.telegram.answerCallbackQuery(cb.id)
    return true
  }

  if (action === 'cancel_yes') {
    const requestId = Number.parseInt(parts[2] ?? '', 10)
    const page = Number.parseInt(parts[3] ?? '0', 10) || 0
    if (!Number.isInteger(requestId)) {
      await ctx.telegram.answerCallbackQuery(cb.id, {
        text: 'Invalid request.',
      })
      return true
    }

    const result = await cancelOwnedRequest(ctx, chatId, requestId)
    if (!result.ok) {
      await ctx.telegram.answerCallbackQuery(cb.id, {
        text: result.reason || 'Could not cancel request.',
        show_alert: true,
      })
      if (result.row) {
        const photographerHandles =
          (await loadPhotographerHandlesByRequestIds(d1, [result.row.id])).get(
            result.row.id
          ) ?? []
        await ctx.telegram.editMessageText(
          chatId,
          msg.message_id,
          formatCustomerRequestDetail(
            result.row,
            statusForRow(result.row, photographerHandles.length),
            photographerHandles
          ),
          {
            parse_mode: 'HTML',
            reply_markup: buildDetailMarkup(
              result.row,
              page,
              photographerHandles.length
            ),
          }
        )
      }
      return true
    }

    const updated = result.row!
    await ctx.telegram.editMessageText(
      chatId,
      msg.message_id,
      formatCustomerRequestDetail(updated, 'cancelled'),
      {
        parse_mode: 'HTML',
        reply_markup: buildDetailMarkup(updated, page),
      }
    )
    await ctx.telegram.answerCallbackQuery(cb.id, {
      text: `Request #${updated.id} cancelled.`,
    })
    return true
  }

  if (action === 'contact') {
    const requestId = Number.parseInt(parts[2] ?? '', 10)
    const row = Number.isInteger(requestId)
      ? await fetchOwnedRequest(d1, chatId, requestId)
      : null
    if (!row) {
      await ctx.telegram.answerCallbackQuery(cb.id, {
        text: 'Request not found.',
        show_alert: true,
      })
      return true
    }

    await setCustomerSession(chatId, {
      step: 'contact_nu_image',
      contactRequestId: row.id,
      contactGroupMessageId: row.groupMessageId
        ? Number(row.groupMessageId)
        : undefined,
    })
    await ctx.telegram.answerCallbackQuery(cb.id)
    await ctx.telegram.sendMessage(
      chatId,
      [
        `<b>💬 Message NU Image — Request #${row.id}</b>`,
        '',
        'Send your message (text, photo, or file) and we will forward it to our team. Select <b>🏠 Main Menu</b> when finished.',
      ].join('\n'),
      { parse_mode: 'HTML', ...customerBackToMenuMarkup() }
    )
    return true
  }

  return false
}
