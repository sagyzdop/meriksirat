import { formatDate } from '@/lib/format'
import { escapeHtml } from '@/lib/telegram/log-format'
import type { InlineKeyboardMarkup, User } from '@/lib/telegram/types'
import { REQUEST_STATUS_LABELS, type PhotoRequestStatus } from './status'
import { computeDefaultDeadline } from './validation'

export interface RequestCardData {
  id: number
  eventName: string
  organization: string
  eventDate: Date
  eventTime: string
  location: string
  photographersNeeded: number
  reward: string
  defaultDeadline: Date
  customerName: string
  customerTelegramUsername?: string | null
}

export interface RequestDraftData {
  eventName: string
  organization: string
  eventDateIso: string
  eventTime: string
  location: string
  photographersNeeded: number
  reward: string
}

export function formatTelegramUserName(from?: User): string {
  if (!from) return 'Telegram User'
  const full = [from.first_name, from.last_name]
    .filter(Boolean)
    .join(' ')
    .trim()
  if (full) return full
  if (from.username) return `@${from.username}`
  return `User ${from.id}`
}

export function formatCustomerContact(
  name: string,
  username?: string | null
): string {
  const safeName = escapeHtml(name)
  const cleanUser = username?.replace(/^@/, '').trim()
  return cleanUser ? `${safeName} (@${escapeHtml(cleanUser)})` : safeName
}

export function formatRequestPreview(draft: RequestDraftData): string {
  const eventDate = new Date(`${draft.eventDateIso}T00:00:00.000Z`)
  const deadline = computeDefaultDeadline(eventDate)
  return [
    '<b>Review your photography request</b>',
    '',
    `📌 <b>Event:</b> ${escapeHtml(draft.eventName)}`,
    `🏛 <b>Organization:</b> ${escapeHtml(draft.organization)}`,
    `📅 <b>Date:</b> ${escapeHtml(formatDate(eventDate))}`,
    `🕑 <b>Time:</b> ${escapeHtml(draft.eventTime)}`,
    `📍 <b>Location:</b> ${escapeHtml(draft.location)}`,
    `📷 <b>Photographers:</b> ${draft.photographersNeeded}`,
    `🎁 <b>Reward:</b> ${escapeHtml(draft.reward)}`,
    `⏳ <b>Default photo deadline:</b> ${escapeHtml(formatDate(deadline))}`,
    '',
    'Tap <b>✅ Submit Request</b> to send this to NU Image.',
  ].join('\n')
}

export function formatRequestCard(
  req: RequestCardData,
  status: PhotoRequestStatus,
  assignedNames: string[] = []
): string {
  const lines = [
    `<b>📸 Photography Request #${req.id}</b>`,
    `Status: ${REQUEST_STATUS_LABELS[status]}`,
    '',
    `📌 <b>Event:</b> ${escapeHtml(req.eventName)}`,
    `🏛 <b>Organization:</b> ${escapeHtml(req.organization)}`,
    `📅 <b>Date:</b> ${escapeHtml(formatDate(req.eventDate))}`,
    `🕑 <b>Time:</b> ${escapeHtml(req.eventTime)}`,
    `📍 <b>Location:</b> ${escapeHtml(req.location)}`,
    `📷 <b>Photographers:</b> ${assignedNames.length}/${req.photographersNeeded}`,
    `🎁 <b>Reward:</b> ${escapeHtml(req.reward)}`,
    `⏳ <b>Deadline:</b> ${escapeHtml(formatDate(req.defaultDeadline))}`,
    `👤 <b>Client:</b> ${formatCustomerContact(req.customerName, req.customerTelegramUsername)}`,
  ]

  if (assignedNames.length > 0) {
    lines.push(
      `🙋 <b>Assigned:</b> ${assignedNames.map(escapeHtml).join(', ')}`
    )
  }

  lines.push(
    '',
    `<i>Reply to this card to message the client.</i>`,
    `#request${req.id}`
  )
  return lines.join('\n')
}

export function requestCardReplyMarkup(
  requestId: number,
  status: PhotoRequestStatus
): InlineKeyboardMarkup {
  if (status === 'pending' || status === 'partially_taken') {
    return {
      inline_keyboard: [
        [{ text: '📸 Take', callback_data: `take:${requestId}` }],
      ],
    }
  }
  return { inline_keyboard: [] }
}

export function formatCustomerRequestDetail(
  req: RequestCardData,
  status: PhotoRequestStatus
): string {
  return [
    `<b>Request #${req.id}</b> — ${REQUEST_STATUS_LABELS[status]}`,
    '',
    `📌 <b>Event:</b> ${escapeHtml(req.eventName)}`,
    `🏛 <b>Organization:</b> ${escapeHtml(req.organization)}`,
    `📅 <b>Date:</b> ${escapeHtml(formatDate(req.eventDate))}`,
    `🕑 <b>Time:</b> ${escapeHtml(req.eventTime)}`,
    `📍 <b>Location:</b> ${escapeHtml(req.location)}`,
    `📷 <b>Photographers:</b> ${req.photographersNeeded}`,
    `🎁 <b>Reward:</b> ${escapeHtml(req.reward)}`,
    `⏳ <b>Default deadline:</b> ${escapeHtml(formatDate(req.defaultDeadline))}`,
  ].join('\n')
}

export function formatCustomerRequestListLine(
  req: Pick<RequestCardData, 'id' | 'eventName' | 'eventDate'>,
  status: PhotoRequestStatus
): string {
  return `<b>#${req.id}</b> ${escapeHtml(req.eventName)} (${escapeHtml(formatDate(req.eventDate))}) — ${REQUEST_STATUS_LABELS[status]}`
}
