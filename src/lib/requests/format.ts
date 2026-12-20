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
  rejectionReason?: string | null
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

export function formatTelegramHandle(
  name: string,
  username?: string | null
): string {
  const cleanUser = username?.replace(/^@/, '').trim()
  return cleanUser ? `@${escapeHtml(cleanUser)}` : escapeHtml(name)
}

export function formatRequestPreview(draft: RequestDraftData): string {
  const eventDate = new Date(`${draft.eventDateIso}T00:00:00.000Z`)
  const deadline = computeDefaultDeadline(eventDate)
  return [
    '<b>📋 Review your photography request</b>',
    '',
    escapeHtml(draft.eventName),
    escapeHtml(draft.organization),
    `${escapeHtml(formatDate(eventDate))} | ${escapeHtml(draft.eventTime)}`,
    escapeHtml(draft.location),
    escapeHtml(draft.reward),
    '',
    `<b>👥 Photographers needed: ${draft.photographersNeeded}</b>`,
    `⏳ Default deadline: ${escapeHtml(formatDate(deadline))}`,
    '',
    'Select <b>✅ Submit Request</b> to send this request to NU Image.',
  ].join('\n')
}

export function formatRequestCard(
  req: RequestCardData,
  status: PhotoRequestStatus,
  assignedNames: string[] = []
): string {
  const lines = [
    `<b>📸 New Request #${req.id}</b>`,
    '',
    `<i>Customer: ${formatTelegramHandle(req.customerName, req.customerTelegramUsername)}</i>`,
    '',
    escapeHtml(req.eventName),
    escapeHtml(req.organization),
    `${escapeHtml(formatDate(req.eventDate))} | ${escapeHtml(req.eventTime)}`,
    escapeHtml(req.location),
    escapeHtml(req.reward),
    '',
    `<b>${status === 'pending' || status === 'taken' ? `${assignedNames.length}/${req.photographersNeeded} ` : ''}${REQUEST_STATUS_LABELS[status]}</b>`,
  ]

  if (assignedNames.length > 0) {
    lines.push(
      '',
      'Photographers:',
      ...assignedNames.map((name) => `• <i>${escapeHtml(name)}</i>`)
    )
  }

  lines.push('', '<i>Reply to this card to message the client.</i>')
  return lines.join('\n')
}

export function requestCardReplyMarkup(
  requestId: number,
  status: PhotoRequestStatus
): InlineKeyboardMarkup {
  if (status === 'pending') {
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
  status: PhotoRequestStatus,
  assignedNames: string[] = []
): string {
  const lines = [
    `<b>📸 Request #${req.id}</b> — ${REQUEST_STATUS_LABELS[status]}`,
    '',
    escapeHtml(req.eventName),
    escapeHtml(req.organization),
    `${escapeHtml(formatDate(req.eventDate))} | ${escapeHtml(req.eventTime)}`,
    escapeHtml(req.location),
    escapeHtml(req.reward),
    '',
    `<b>👥 Photographers (${assignedNames.length}/${req.photographersNeeded}):</b>`,
  ]

  if (assignedNames.length > 0) {
    lines.push(...assignedNames.map((name) => `• <i>${escapeHtml(name)}</i>`))
  } else {
    lines.push('• <i>No photographers yet</i>')
  }

  if (status === 'rejected' && req.rejectionReason)
    lines.push('', `Reason: ${escapeHtml(req.rejectionReason)}`)
  lines.push(
    '',
    `⏳ Default deadline: ${escapeHtml(formatDate(req.defaultDeadline))}`
  )
  return lines.join('\n')
}

export function formatCustomerRequestListLine(
  req: Pick<RequestCardData, 'id' | 'eventName' | 'eventDate'>,
  status: PhotoRequestStatus
): string {
  return `<b>#${req.id}</b> ${escapeHtml(req.eventName)} (${escapeHtml(formatDate(req.eventDate))}) — ${REQUEST_STATUS_LABELS[status]}`
}
