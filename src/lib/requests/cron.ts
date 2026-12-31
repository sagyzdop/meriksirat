import { and, eq, isNull, sql } from 'drizzle-orm'
import { db } from '@/db'
import { photoRequest, requestPhotographer, user } from '@/db/schema'
import type { Budget } from '@/lib/cron/budget'
import { formatDate } from '@/lib/format'
import { findUsersWithPermission } from '@/lib/roles/server'
import { TelegramAPI } from '@/lib/telegram/api'
import { escapeHtml } from '@/lib/telegram/log-format'
import { logRequestActivity } from '@/lib/telegram/logging'
import {
  formatPhotographerHandle,
  notifyCustomerMessage,
  syncRequestGroupCard,
  type RequestNotificationEnv,
} from './card-sync'
import { formatCustomerRejectedMessage } from './format'
import { dueDeadlineReminders } from './reminders'
import { hasRequestEventPassed } from './validation'

const REMINDER_SUBREQUEST_CAP = 10
const EXPIRED_CLOSE_SUBREQUEST_CAP = 10
export const EXPIRED_UNTAKEN_REJECTION_REASON =
  'No photographer was available before the event passed.'

export interface RequestCronEnv extends RequestNotificationEnv {
  meriksirat_d1: D1Database
  TELEGRAM_MEMBER_BOT_TOKEN?: string
  TELEGRAM_CUSTOMER_BOT_TOKEN?: string
}

export interface ExpiredUntakenRunSummary {
  checked: number
  closed: number
}

export interface DeadlineReminderRunSummary {
  checked: number
  sent3d: number
  sentDueDay: number
  sentOverdue: number
  sentOverdueStaff: number
}

const openParentRequest = sql`exists (
  select 1 from photo_request pr
  where pr.id = ${requestPhotographer.requestId}
    and pr.cancelled_at is null
    and pr.completed_at is null
    and pr.rejected_at is null
)`

const noSubmittedLinkedAlbum = sql`not exists (
  select 1 from album a
  where a.request_id = ${requestPhotographer.requestId}
    and a.deleted_at is null
    and a.review_status in ('awaiting_review', 'approved')
    and (
      a.owner_user_id = ${requestPhotographer.photographerUserId}
      or exists (
        select 1 from album_member am
        where am.album_id = a.id
          and am.user_id = ${requestPhotographer.photographerUserId}
      )
    )
)`

async function getOverdueNotificationRecipients(
  database: ReturnType<typeof db>
) {
  return await findUsersWithPermission(database, 'canManageRequests')
}

export async function sendRequestDeadlineReminders(
  env: RequestCronEnv,
  budget: Budget,
  now: Date = new Date()
): Promise<DeadlineReminderRunSummary> {
  const summary: DeadlineReminderRunSummary = {
    checked: 0,
    sent3d: 0,
    sentDueDay: 0,
    sentOverdue: 0,
    sentOverdueStaff: 0,
  }

  if (!env.TELEGRAM_MEMBER_BOT_TOKEN) return summary

  const subBudget = budget.sub(REMINDER_SUBREQUEST_CAP)
  if (!subBudget.canAfford(1)) return summary

  const database = db(env.meriksirat_d1)
  const rows = await database
    .select({
      slot: requestPhotographer,
      request: photoRequest,
      photographerChatId: user.telegramChatId,
      photographerName: user.name,
      photographerFirstName: user.firstName,
      photographerLastName: user.lastName,
      photographerTelegramUsername: user.telegramUsername,
      photographerBannedAt: user.bannedAt,
    })
    .from(requestPhotographer)
    .innerJoin(photoRequest, eq(requestPhotographer.requestId, photoRequest.id))
    .innerJoin(user, eq(requestPhotographer.photographerUserId, user.id))
    .where(
      and(
        eq(requestPhotographer.status, 'assigned'),
        isNull(photoRequest.cancelledAt),
        isNull(photoRequest.completedAt),
        isNull(photoRequest.rejectedAt),
        isNull(user.bannedAt),
        noSubmittedLinkedAlbum
      )
    )

  summary.checked = rows.length
  if (rows.length === 0) return summary

  const telegram = new TelegramAPI(env.TELEGRAM_MEMBER_BOT_TOKEN)
  let staffRecipients: Array<{
    id: string
    telegramChatId: string | null
  }> | null = null

  for (const row of rows) {
    if (!subBudget.canAfford(1)) break

    const effectiveDeadline = row.slot.deadline ?? row.request.defaultDeadline
    const dueKinds = dueDeadlineReminders(
      {
        effectiveDeadline,
        reminder3dSentAt: row.slot.reminder3dSentAt,
        reminderDueDaySentAt: row.slot.reminderDueDaySentAt,
        reminderOverdueSentAt: row.slot.reminderOverdueSentAt,
        overdueInternalNotifiedAt: row.slot.overdueInternalNotifiedAt,
      },
      now
    )
    if (dueKinds.length === 0) continue

    const eventTitle = escapeHtml(row.request.eventName)
    const deadlineText = escapeHtml(formatDate(effectiveDeadline))
    const handle = formatPhotographerHandle({
      name: row.photographerName,
      firstName: row.photographerFirstName,
      lastName: row.photographerLastName,
      telegramUsername: row.photographerTelegramUsername,
    })

    for (const kind of dueKinds) {
      if (kind === 'three_days') {
        if (!row.photographerChatId) continue
        if (!subBudget.take(1)) break
        const claimed = await database
          .update(requestPhotographer)
          .set({ reminder3dSentAt: now })
          .where(
            and(
              eq(requestPhotographer.id, row.slot.id),
              eq(requestPhotographer.status, 'assigned'),
              isNull(requestPhotographer.reminder3dSentAt),
              openParentRequest,
              noSubmittedLinkedAlbum
            )
          )
          .returning({ id: requestPhotographer.id })
          .get()
        if (!claimed) continue

        try {
          await telegram.sendMessage(
            row.photographerChatId,
            `⏳ <b>Deadline in 3 days — Request #${row.request.id}</b>\n\nAlbum for <b>${eventTitle}</b> is due on <b>${deadlineText}</b>.`,
            { parse_mode: 'HTML' }
          )
          summary.sent3d++
        } catch (error) {
          await database
            .update(requestPhotographer)
            .set({ reminder3dSentAt: null })
            .where(eq(requestPhotographer.id, row.slot.id))
          console.error('Failed to send 3-day deadline reminder:', error)
        }
        continue
      }

      if (kind === 'due_day') {
        if (!row.photographerChatId) continue
        if (!subBudget.take(1)) break
        const claimed = await database
          .update(requestPhotographer)
          .set({ reminderDueDaySentAt: now })
          .where(
            and(
              eq(requestPhotographer.id, row.slot.id),
              eq(requestPhotographer.status, 'assigned'),
              isNull(requestPhotographer.reminderDueDaySentAt),
              openParentRequest,
              noSubmittedLinkedAlbum
            )
          )
          .returning({ id: requestPhotographer.id })
          .get()
        if (!claimed) continue

        try {
          await telegram.sendMessage(
            row.photographerChatId,
            `📅 <b>Album due today — Request #${row.request.id}</b>\n\nPlease upload and submit the album for <b>${eventTitle}</b> today (<b>${deadlineText}</b>).`,
            { parse_mode: 'HTML' }
          )
          summary.sentDueDay++
        } catch (error) {
          await database
            .update(requestPhotographer)
            .set({ reminderDueDaySentAt: null })
            .where(eq(requestPhotographer.id, row.slot.id))
          console.error('Failed to send due-day deadline reminder:', error)
        }
        continue
      }

      if (kind === 'overdue_photographer') {
        if (!row.photographerChatId) continue
        if (!subBudget.take(1)) break
        const claimed = await database
          .update(requestPhotographer)
          .set({ reminderOverdueSentAt: now })
          .where(
            and(
              eq(requestPhotographer.id, row.slot.id),
              eq(requestPhotographer.status, 'assigned'),
              isNull(requestPhotographer.reminderOverdueSentAt),
              openParentRequest,
              noSubmittedLinkedAlbum
            )
          )
          .returning({ id: requestPhotographer.id })
          .get()
        if (!claimed) continue

        try {
          await telegram.sendMessage(
            row.photographerChatId,
            `⚠️ <b>Album overdue — Request #${row.request.id}</b>\n\nThe deadline for <b>${eventTitle}</b> (${deadlineText}) has passed. Please submit the album as soon as possible or contact NU Image.`,
            { parse_mode: 'HTML' }
          )
          summary.sentOverdue++
        } catch (error) {
          await database
            .update(requestPhotographer)
            .set({ reminderOverdueSentAt: null })
            .where(eq(requestPhotographer.id, row.slot.id))
          console.error('Failed to send overdue photographer reminder:', error)
        }
        continue
      }

      if (kind === 'overdue_staff') {
        if (staffRecipients === null) {
          staffRecipients = await getOverdueNotificationRecipients(database)
        }
        const targets = staffRecipients.filter(
          (r) => r.telegramChatId && r.id !== row.slot.photographerUserId
        )
        if (targets.length === 0) {
          await database
            .update(requestPhotographer)
            .set({ overdueInternalNotifiedAt: now })
            .where(
              and(
                eq(requestPhotographer.id, row.slot.id),
                eq(requestPhotographer.status, 'assigned'),
                isNull(requestPhotographer.overdueInternalNotifiedAt),
                openParentRequest,
                noSubmittedLinkedAlbum
              )
            )
          continue
        }

        if (!subBudget.take(targets.length)) break

        const claimed = await database
          .update(requestPhotographer)
          .set({ overdueInternalNotifiedAt: now })
          .where(
            and(
              eq(requestPhotographer.id, row.slot.id),
              eq(requestPhotographer.status, 'assigned'),
              isNull(requestPhotographer.overdueInternalNotifiedAt),
              openParentRequest
            )
          )
          .returning({ id: requestPhotographer.id })
          .get()
        if (!claimed) continue

        let deliveredAny = false
        for (const recipient of targets) {
          if (!recipient.telegramChatId) continue
          try {
            await telegram.sendMessage(
              recipient.telegramChatId,
              `⚠️ <b>Overdue request — Request #${row.request.id}</b>\n\n<b>${eventTitle}</b>\nPhotographer: ${escapeHtml(handle)}\nDeadline was <b>${deadlineText}</b>.`,
              { parse_mode: 'HTML' }
            )
            deliveredAny = true
            summary.sentOverdueStaff++
          } catch (error) {
            console.error('Failed to send overdue staff alert:', error)
          }
        }

        if (!deliveredAny) {
          await database
            .update(requestPhotographer)
            .set({ overdueInternalNotifiedAt: null })
            .where(eq(requestPhotographer.id, row.slot.id))
        }
      }
    }
  }

  return summary
}

export async function closeExpiredUntakenRequests(
  env: RequestCronEnv,
  budget: Budget,
  now: Date = new Date()
): Promise<ExpiredUntakenRunSummary> {
  const summary: ExpiredUntakenRunSummary = {
    checked: 0,
    closed: 0,
  }

  const subBudget = budget.sub(EXPIRED_CLOSE_SUBREQUEST_CAP)
  if (!subBudget.canAfford(1)) return summary

  const database = db(env.meriksirat_d1)
  const candidates = await database
    .select({
      id: photoRequest.id,
      eventDate: photoRequest.eventDate,
      eventStartMinutes: photoRequest.eventStartMinutes,
      eventEndMinutes: photoRequest.eventEndMinutes,
    })
    .from(photoRequest)
    .where(
      and(
        isNull(photoRequest.cancelledAt),
        isNull(photoRequest.completedAt),
        isNull(photoRequest.rejectedAt),
        sql`not exists (
          select 1 from request_photographer rp
          where rp.request_id = ${photoRequest.id}
            and rp.status = 'assigned'
        )`
      )
    )

  summary.checked = candidates.length
  const expired = candidates.filter((req) => hasRequestEventPassed(req, now))
  if (expired.length === 0) return summary

  for (const candidate of expired) {
    // Reserve up to 3 subrequests (group card sync + customer DM + audit log).
    if (!subBudget.take(3)) break

    const updated = await database
      .update(photoRequest)
      .set({
        rejectedAt: now,
        rejectedBy: null,
        rejectionReason: EXPIRED_UNTAKEN_REJECTION_REASON,
        updatedAt: now,
      })
      .where(
        and(
          eq(photoRequest.id, candidate.id),
          isNull(photoRequest.cancelledAt),
          isNull(photoRequest.completedAt),
          isNull(photoRequest.rejectedAt),
          sql`not exists (
            select 1 from request_photographer rp
            where rp.request_id = ${photoRequest.id}
              and rp.status = 'assigned'
          )`
        )
      )
      .returning()
      .get()

    if (!updated) continue

    await syncRequestGroupCard(env, updated.id)
    await notifyCustomerMessage(
      env,
      updated.customerTelegramChatId,
      formatCustomerRejectedMessage(updated, EXPIRED_UNTAKEN_REJECTION_REASON)
    )
    await logRequestActivity({
      requestId: updated.id,
      eventName: updated.eventName,
      organization: updated.organization,
      action: 'rejected',
      actorName: 'system',
      reason: EXPIRED_UNTAKEN_REJECTION_REASON,
    })

    summary.closed++
  }

  return summary
}
