import { and, asc, desc, eq, isNull } from 'drizzle-orm'
import { db } from '@/db'
import { photoRequest, requestAssignment, user } from '@/db/schema'
import { formatDate } from '@/lib/format'
import { formatPhotographerHandle } from '@/lib/requests/card-sync'
import { proposeAssignmentSwap } from '@/lib/requests/swaps'
import type { BotContext } from '../context'
import { escapeHtml } from '../log-format'
import { backToMenuMarkup, mainMenuMarkup } from '../menu'
import { requireLinkedUser } from '../server-utils'
import { clearBotSession } from '../session'
import type { InlineKeyboardButton, InlineKeyboardMarkup } from '../types'

const PAGE_SIZE = 5

export interface MemberAssignmentRow {
  id: number
  requestId: number
  status: 'assigned' | 'replaced' | 'cancelled'
  deadline: Date | null
  assignedAt: Date
  replacementToUserId: string | null
  replacementHandle: string | null
  eventName: string
  organization: string
  eventDate: Date
  eventTime: string
  location: string
  reward: string
  defaultDeadline: Date
  cancelledAt: Date | null
}

export async function fetchMemberActiveAssignments(
  d1: D1Database,
  userId: string
): Promise<MemberAssignmentRow[]> {
  const database = db(d1)
  const rows = await database
    .select({
      id: requestAssignment.id,
      requestId: requestAssignment.requestId,
      status: requestAssignment.status,
      deadline: requestAssignment.deadline,
      assignedAt: requestAssignment.assignedAt,
      replacementToUserId: requestAssignment.replacementToUserId,
      eventName: photoRequest.eventName,
      organization: photoRequest.organization,
      eventDate: photoRequest.eventDate,
      eventTime: photoRequest.eventTime,
      location: photoRequest.location,
      reward: photoRequest.reward,
      defaultDeadline: photoRequest.defaultDeadline,
      cancelledAt: photoRequest.cancelledAt,
    })
    .from(requestAssignment)
    .innerJoin(photoRequest, eq(requestAssignment.requestId, photoRequest.id))
    .where(
      and(
        eq(requestAssignment.photographerUserId, userId),
        eq(requestAssignment.status, 'assigned'),
        isNull(photoRequest.cancelledAt),
        isNull(photoRequest.completedAt),
        isNull(photoRequest.rejectedAt)
      )
    )
    .orderBy(asc(photoRequest.eventDate), asc(requestAssignment.id))

  const replacementIds = [
    ...new Set(
      rows
        .map((r) => r.replacementToUserId)
        .filter((id): id is string => id !== null)
    ),
  ]
  const handleById = new Map<string, string>()
  for (const repId of replacementIds) {
    const target = await database
      .select({
        name: user.name,
        firstName: user.firstName,
        lastName: user.lastName,
        telegramUsername: user.telegramUsername,
      })
      .from(user)
      .where(eq(user.id, repId))
      .limit(1)
      .then((res) => res[0])
    if (target) handleById.set(repId, formatPhotographerHandle(target))
  }

  return rows.map((row) => ({
    ...row,
    replacementHandle: row.replacementToUserId
      ? (handleById.get(row.replacementToUserId) ?? 'member')
      : null,
  }))
}

export async function fetchIncomingSwapOffers(d1: D1Database, userId: string) {
  return await db(d1)
    .select({
      assignmentId: requestAssignment.id,
      requestId: photoRequest.id,
      eventName: photoRequest.eventName,
      eventDate: photoRequest.eventDate,
      eventTime: photoRequest.eventTime,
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
        eq(requestAssignment.replacementToUserId, userId),
        eq(requestAssignment.status, 'assigned'),
        isNull(photoRequest.cancelledAt),
        isNull(photoRequest.completedAt),
        isNull(photoRequest.rejectedAt)
      )
    )
    .orderBy(desc(requestAssignment.replacementRequestedAt))
}

export function buildAssignmentsListMessage(
  active: MemberAssignmentRow[],
  incoming: Awaited<ReturnType<typeof fetchIncomingSwapOffers>>,
  page: number
): { text: string; replyMarkup: InlineKeyboardMarkup } {
  const lines: string[] = []
  const keyboard: InlineKeyboardButton[][] = []

  if (incoming.length > 0) {
    lines.push('<b>🔄 Incoming swap offers</b>')
    for (const offer of incoming) {
      const fromHandle = formatPhotographerHandle({
        name: offer.requesterName,
        firstName: offer.requesterFirstName,
        lastName: offer.requesterLastName,
        telegramUsername: offer.requesterTelegramUsername,
      })
      lines.push(
        `• <b>#${offer.requestId}</b> ${escapeHtml(offer.eventName)} (${escapeHtml(formatDate(offer.eventDate))}) from ${escapeHtml(fromHandle)}`
      )
      keyboard.push([
        {
          text: `✅ Accept #${offer.requestId}`,
          callback_data: `aswap:accept:${offer.assignmentId}`,
        },
        {
          text: `❌ Decline #${offer.requestId}`,
          callback_data: `aswap:decline:${offer.assignmentId}`,
        },
      ])
    }
    lines.push('')
  }

  if (active.length === 0) {
    lines.push(
      '<b>📸 My Requests</b>',
      '',
      'You have no active photography requests right now.'
    )
    return {
      text: lines.join('\n'),
      replyMarkup: { inline_keyboard: keyboard },
    }
  }

  const totalPages = Math.max(1, Math.ceil(active.length / PAGE_SIZE))
  const safePage = Math.max(0, Math.min(page, totalPages - 1))
  const slice = active.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE)

  lines.push(
    `<b>📸 My Requests</b> (${active.length} active, page ${safePage + 1}/${totalPages})`,
    ''
  )

  for (const item of slice) {
    const deadline = item.deadline ?? item.defaultDeadline
    const swapNote = item.replacementHandle
      ? ` · 🔄 swap pending (${escapeHtml(item.replacementHandle)})`
      : ''
    lines.push(
      `<b>#${item.requestId}</b> ${escapeHtml(item.eventName)} (${escapeHtml(formatDate(item.eventDate))}) — ⏳ ${escapeHtml(formatDate(deadline))}${swapNote}`
    )
    keyboard.push([
      {
        text: `#${item.requestId} — ${item.eventName.slice(0, 34)}`,
        callback_data: `massign:view:${item.id}:${safePage}`,
      },
    ])
  }

  if (totalPages > 1) {
    const navRow: InlineKeyboardButton[] = []
    if (safePage > 0) {
      navRow.push({
        text: '⬅️ Previous',
        callback_data: `massign:list:${safePage - 1}`,
      })
    }
    if (safePage < totalPages - 1) {
      navRow.push({
        text: 'Next ➡️',
        callback_data: `massign:list:${safePage + 1}`,
      })
    }
    keyboard.push(navRow)
  }

  lines.push('', 'Select a request to view details or swap photographer.')
  return {
    text: lines.join('\n'),
    replyMarkup: { inline_keyboard: keyboard },
  }
}

export function buildAssignmentDetailMessage(
  item: MemberAssignmentRow,
  page: number
): { text: string; replyMarkup: InlineKeyboardMarkup } {
  const deadline = item.deadline ?? item.defaultDeadline
  const lines = [
    `<b>📸 Assignment — Request #${item.requestId}</b>`,
    '',
    escapeHtml(item.eventName),
    escapeHtml(item.organization),
    `${escapeHtml(formatDate(item.eventDate))} | ${escapeHtml(item.eventTime)}`,
    escapeHtml(item.location),
    escapeHtml(item.reward),
    '',
    `⏳ Album deadline: ${escapeHtml(formatDate(deadline))}`,
  ]

  const rows: InlineKeyboardButton[][] = []
  if (item.replacementHandle) {
    lines.push(
      `🔄 Pending swap offer to <i>${escapeHtml(item.replacementHandle)}</i>`
    )
    rows.push([
      {
        text: '❌ Cancel Pending Swap',
        callback_data: `aswap:cancel:${item.id}:${page}`,
      },
    ])
  } else {
    rows.push([
      {
        text: '🔄 Swap Photographer',
        callback_data: `massign:swap:${item.id}`,
      },
    ])
  }
  rows.push([
    { text: '⬅️ Back to requests', callback_data: `massign:list:${page}` },
  ])

  return {
    text: lines.join('\n'),
    replyMarkup: { inline_keyboard: rows },
  }
}

export async function renderMyAssignments(ctx: BotContext): Promise<void> {
  const linked = await requireLinkedUser(ctx)
  if (!linked) return

  const d1 = ctx.env.meriksirat_d1 as D1Database
  const [active, incoming] = await Promise.all([
    fetchMemberActiveAssignments(d1, linked.userId),
    fetchIncomingSwapOffers(d1, linked.userId),
  ])

  const view = buildAssignmentsListMessage(active, incoming, 0)
  await ctx.reply(view.text, {
    parse_mode: 'HTML',
    reply_markup:
      view.replyMarkup.inline_keyboard.length > 0
        ? view.replyMarkup
        : mainMenuMarkup().reply_markup,
  })
}

export async function handleSwapUsernameInput(
  ctx: BotContext,
  chatId: string,
  userId: string,
  assignmentId: number,
  text: string
): Promise<void> {
  const result = await proposeAssignmentSwap(ctx.env, {
    assignmentId,
    requesterUserId: userId,
    targetUsername: text,
  })

  if (!result.ok) {
    await ctx.reply(
      `${result.message}\n\nSend another @username or select 🏠 Main Menu to cancel.`,
      backToMenuMarkup()
    )
    return
  }

  await clearBotSession('session', chatId)
  await ctx.reply(`✅ ${result.message}`, mainMenuMarkup())
}
