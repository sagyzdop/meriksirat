import { and, asc, eq, sql } from 'drizzle-orm'
import type { Database } from '@/db'
import {
  photoRequest,
  requestAssignment,
  requestNotification,
  user,
} from '@/db/schema'
import { TelegramAPI } from '@/lib/telegram/api'
import { loadPermissions } from '@/lib/roles/server'
import { formatPhotographerHandle } from './card-sync'
import { formatRequestCard, requestCardReplyMarkup } from './format'
import { derivePhotoRequestStatus } from './status'

type Notification = typeof requestNotification.$inferSelect
type NotificationInput = Pick<Notification, 'id' | 'audience' | 'text'> &
  Partial<
    Pick<
      Notification,
      | 'requestId'
      | 'recipient'
      | 'callbackData'
      | 'kind'
      | 'photographerId'
      | 'reminderGeneration'
    >
  >
export async function enqueueRequestNotification(
  database: Database,
  input: NotificationInput
) {
  await database
    .insert(requestNotification)
    .values({ ...input, createdAt: new Date() })
    .onConflictDoNothing()
}

export interface RequestNotificationEnv {
  DEV?: string
  REQUEST_SHARED_PREVIEW?: string
  TELEGRAM_REQUEST_DRY_RUN?: string
  TELEGRAM_CUSTOMER_BOT_TOKEN?: string
  TELEGRAM_MEMBER_BOT_TOKEN?: string
  TELEGRAM_CLUB_CHANNEL_ID?: string
  TELEGRAM_APPLICATIONS_CHAT_ID?: string
  BETTER_AUTH_URL?: string
}
export type RequestNotificationTransport = (message: {
  id: string
  audience: Notification['audience']
  recipient: string
  text: string
  callbackData: string | null
  messageId?: number
  replyMarkup?: ReturnType<typeof requestCardReplyMarkup>
}) => Promise<unknown>

export function requestDryRun(env: RequestNotificationEnv) {
  return (
    env.REQUEST_SHARED_PREVIEW === 'true' ||
    env.TELEGRAM_REQUEST_DRY_RUN === 'true' ||
    (env.DEV === 'true' && env.TELEGRAM_REQUEST_DRY_RUN !== 'false')
  )
}

async function memberStillEligible(
  database: Database,
  notification: Notification
) {
  if (notification.audience !== 'member') return true
  if (!notification.recipient) return false
  const matches = await database
    .select()
    .from(user)
    .where(eq(user.telegramChatId, notification.recipient))
    .limit(2)
    .all()
  if (matches.length !== 1) return false
  const member = matches[0]
  if (member.status !== 'Active' || member.bannedAt) return false
  if (!member.isMember && member.role !== 'admin') return false
  if (notification.kind === 'weekly-report')
    return (
      notification.id.endsWith(':' + member.id) &&
      (await loadPermissions(database, member.id)).includes(
        'canReceiveWeeklyReport'
      )
    )
  if (notification.kind === 'reminder' && notification.id.includes(':alert:'))
    return (
      notification.id.endsWith(':alert:' + member.id) &&
      (await loadPermissions(database, member.id)).includes(
        'canReceiveOverdueNotifications'
      )
    )
  if (notification.kind === 'reminder')
    return member.isMember && notification.photographerId === member.id
  return true
}

async function reminderStillApplies(database: Database, n: Notification) {
  if (n.kind !== 'reminder') return true
  if (n.requestId == null || !n.photographerId || n.reminderGeneration == null)
    return false
  const row = await database
    .select({ id: requestAssignment.id })
    .from(requestAssignment)
    .where(
      and(
        eq(requestAssignment.requestId, n.requestId),
        eq(requestAssignment.photographerUserId, n.photographerId),
        eq(requestAssignment.reminderGeneration, n.reminderGeneration),
        eq(requestAssignment.status, 'assigned'),
        sql`EXISTS (SELECT 1 FROM photo_request r WHERE r.id=${requestAssignment.requestId} AND r.completed_at IS NULL AND r.rejected_at IS NULL AND r.cancelled_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM album a WHERE a.request_id=${requestAssignment.requestId} AND a.deleted_at IS NULL AND a.review_status IN ('awaiting_review','approved')
      AND (a.owner_user_id=${requestAssignment.photographerUserId} OR EXISTS (SELECT 1 FROM album_member m WHERE m.album_id=a.id AND m.user_id=${requestAssignment.photographerUserId})))`
      )
    )
    .get()
  return !!row
}

async function applicationCard(database: Database, requestId: number) {
  const request = await database
    .select()
    .from(photoRequest)
    .where(eq(photoRequest.id, requestId))
    .get()
  if (!request) return null
  const people = await database
    .select({
      name: user.name,
      firstName: user.firstName,
      lastName: user.lastName,
      telegramUsername: user.telegramUsername,
    })
    .from(requestAssignment)
    .innerJoin(user, eq(user.id, requestAssignment.photographerUserId))
    .where(
      and(
        eq(requestAssignment.requestId, requestId),
        eq(requestAssignment.status, 'assigned')
      )
    )
    .orderBy(requestAssignment.assignedAt)
    .all()
  const status = derivePhotoRequestStatus({
    completedAt: request.completedAt,
    rejectedAt: request.rejectedAt,
    cancelledAt: request.cancelledAt,
    photographersNeeded: request.photographersNeeded,
    activeAssignmentCount: people.length,
  })
  return {
    request,
    text: formatRequestCard(
      request,
      status,
      people.map(formatPhotographerHandle)
    ),
    markup: requestCardReplyMarkup(requestId, status),
  }
}

export async function flushRequestNotifications(
  database: Database,
  env: RequestNotificationEnv,
  options: {
    transport?: RequestNotificationTransport
    limit?: number
  } = {}
) {
  const summary = { sent: 0, simulated: 0, failed: 0, skipped: 0, pending: 0 }
  // The automatically deployed branch shares staging D1 with other branches. Never claim its outbox.
  if (env.REQUEST_SHARED_PREVIEW === 'true' && !options.transport)
    return summary
  const pending = await database
    .select()
    .from(requestNotification)
    .where(eq(requestNotification.state, 'pending'))
    .orderBy(asc(requestNotification.createdAt), asc(requestNotification.id))
    .limit(Math.max(1, Math.min(100, options.limit ?? 20)))
    .all()
  for (const n of pending) {
    const dryRun = !options.transport && requestDryRun(env)
    const token =
      n.audience === 'customer'
        ? env.TELEGRAM_CUSTOMER_BOT_TOKEN
        : env.TELEGRAM_MEMBER_BOT_TOKEN
    let recipient =
      n.audience === 'applications'
        ? env.TELEGRAM_APPLICATIONS_CHAT_ID
        : n.audience === 'audit'
          ? env.TELEGRAM_CLUB_CHANNEL_ID
          : n.recipient
    if (
      (!recipient && n.audience !== 'applications') ||
      (!options.transport &&
        (!token || dryRun) &&
        env.TELEGRAM_REQUEST_DRY_RUN !== 'true')
    ) {
      summary.pending++
      continue
    }
    const claim = await database
      .update(requestNotification)
      .set({ state: 'sending' })
      .where(
        and(
          eq(requestNotification.id, n.id),
          eq(requestNotification.state, 'pending'),
          n.audience === 'applications' && n.requestId != null
            ? sql`NOT EXISTS (SELECT 1 FROM request_notification other WHERE other.request_id=${n.requestId} AND other.audience='applications' AND other.state='sending')`
            : undefined
        )
      )
      .returning({ id: requestNotification.id })
    if (!claim.length) continue
    try {
      if (
        !(await memberStillEligible(database, n)) ||
        !(await reminderStillApplies(database, n))
      ) {
        await database
          .update(requestNotification)
          .set({
            state: 'skipped',
            error: 'Recipient or reminder no longer eligible',
          })
          .where(eq(requestNotification.id, n.id))
        summary.skipped++
        continue
      }
      const card =
        n.audience === 'applications' && n.requestId != null
          ? await applicationCard(database, n.requestId)
          : null
      if (card?.request.groupChatId) recipient = card.request.groupChatId
      if (!recipient) {
        await database
          .update(requestNotification)
          .set({ state: 'pending' })
          .where(eq(requestNotification.id, n.id))
        summary.pending++
        continue
      }
      const messageId = card?.request.groupMessageId
        ? Number(card.request.groupMessageId)
        : undefined
      const text = (card?.text ?? n.text)
        .replaceAll(
          '{{APP_URL}}',
          env.BETTER_AUTH_URL?.replace(/\/+$/, '') || ''
        )
        .slice(0, 4000)
      const callbackData =
        card?.markup.inline_keyboard?.[0]?.[0]?.callback_data ?? n.callbackData
      let delivery: unknown
      if (options.transport)
        delivery = await options.transport({
          id: n.id,
          audience: n.audience,
          recipient,
          text,
          callbackData,
          messageId,
          replyMarkup: card?.markup,
        })
      else if (!dryRun && token) {
        const api = new TelegramAPI(token)
        if (card && messageId) {
          try {
            delivery = await api.editMessageText(recipient, messageId, text, {
              parse_mode: 'HTML',
              reply_markup: card.markup,
            })
          } catch (e) {
            if (!String(e).includes('message is not modified')) throw e
          }
        } else
          delivery = await api.sendMessage(
            recipient,
            text,
            card ? { parse_mode: 'HTML', reply_markup: card.markup } : undefined
          )
      }
      if (card && !messageId) {
        const delivered =
          delivery && typeof delivery === 'object' && 'message_id' in delivery
            ? Number(delivery.message_id)
            : undefined
        const fakeId =
          dryRun || options.transport
            ? Array.from(n.id).reduce(
                (value, ch) => (Math.imul(value, 31) + ch.charCodeAt(0)) >>> 0,
                1
              ) || 1
            : undefined
        const id = delivered ?? fakeId
        if (!id) throw new Error('Missing application message ID')
        await database
          .update(photoRequest)
          .set({ groupChatId: recipient, groupMessageId: String(id) })
          .where(
            and(
              eq(photoRequest.id, card.request.id),
              sql`${photoRequest.groupMessageId} IS NULL`
            )
          )
      }
      await database
        .update(requestNotification)
        .set({
          state: 'sent',
          sentAt: new Date(),
          error: dryRun ? 'Simulated locally' : null,
        })
        .where(eq(requestNotification.id, n.id))
      if (dryRun) summary.simulated++
      else summary.sent++
    } catch {
      await database
        .update(requestNotification)
        .set({ state: 'failed', error: 'Delivery failed or uncertain' })
        .where(eq(requestNotification.id, n.id))
      summary.failed++
    }
  }
  return summary
}
