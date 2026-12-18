import { and, eq, isNotNull, isNull } from 'drizzle-orm'
import { db } from '@/db'
import { photoRequest, requestAssignment, user } from '@/db/schema'
import type { Budget } from '@/lib/cron/budget'
import { formatDate } from '@/lib/format'
import { TelegramAPI } from '@/lib/telegram/api'
import { escapeHtml } from '@/lib/telegram/log-format'
import { formatPhotographerHandle } from './card-sync'
import { dueDeadlineReminders } from './reminders'

const REMINDER_SUBREQUEST_CAP = 10

export interface RequestCronEnv {
  meriksirat_d1: D1Database
  TELEGRAM_MEMBER_BOT_TOKEN?: string
}

export interface DeadlineReminderRunSummary {
  checked: number
  sent3d: number
  sentDueDay: number
  sentOverdue: number
  sentOverdueStaff: number
}

async function getOverdueNotificationRecipients(
  database: ReturnType<typeof db>
) {
  return await database
    .select({
      id: user.id,
      telegramChatId: user.telegramChatId,
    })
    .from(user)
    .where(
      and(
        eq(user.role, 'admin'),
        eq(user.status, 'Active'),
        isNull(user.bannedAt),
        isNotNull(user.telegramChatId)
      )
    )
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
      assignment: requestAssignment,
      request: photoRequest,
      photographerChatId: user.telegramChatId,
      photographerName: user.name,
      photographerFirstName: user.firstName,
      photographerLastName: user.lastName,
      photographerTelegramUsername: user.telegramUsername,
      photographerBannedAt: user.bannedAt,
    })
    .from(requestAssignment)
    .innerJoin(photoRequest, eq(requestAssignment.requestId, photoRequest.id))
    .innerJoin(user, eq(requestAssignment.photographerUserId, user.id))
    .where(
      and(
        eq(requestAssignment.status, 'assigned'),
        isNull(photoRequest.cancelledAt),
        isNull(user.bannedAt)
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

    const effectiveDeadline =
      row.assignment.deadline ?? row.request.defaultDeadline
    const dueKinds = dueDeadlineReminders(
      {
        effectiveDeadline,
        reminder3dSentAt: row.assignment.reminder3dSentAt,
        reminderDueDaySentAt: row.assignment.reminderDueDaySentAt,
        reminderOverdueSentAt: row.assignment.reminderOverdueSentAt,
        overdueInternalNotifiedAt: row.assignment.overdueInternalNotifiedAt,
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
          .update(requestAssignment)
          .set({ reminder3dSentAt: now })
          .where(
            and(
              eq(requestAssignment.id, row.assignment.id),
              isNull(requestAssignment.reminder3dSentAt)
            )
          )
          .returning({ id: requestAssignment.id })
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
            .update(requestAssignment)
            .set({ reminder3dSentAt: null })
            .where(eq(requestAssignment.id, row.assignment.id))
          console.error('Failed to send 3-day deadline reminder:', error)
        }
        continue
      }

      if (kind === 'due_day') {
        if (!row.photographerChatId) continue
        if (!subBudget.take(1)) break
        const claimed = await database
          .update(requestAssignment)
          .set({ reminderDueDaySentAt: now })
          .where(
            and(
              eq(requestAssignment.id, row.assignment.id),
              isNull(requestAssignment.reminderDueDaySentAt)
            )
          )
          .returning({ id: requestAssignment.id })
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
            .update(requestAssignment)
            .set({ reminderDueDaySentAt: null })
            .where(eq(requestAssignment.id, row.assignment.id))
          console.error('Failed to send due-day deadline reminder:', error)
        }
        continue
      }

      if (kind === 'overdue_photographer') {
        if (!row.photographerChatId) continue
        if (!subBudget.take(1)) break
        const claimed = await database
          .update(requestAssignment)
          .set({ reminderOverdueSentAt: now })
          .where(
            and(
              eq(requestAssignment.id, row.assignment.id),
              isNull(requestAssignment.reminderOverdueSentAt)
            )
          )
          .returning({ id: requestAssignment.id })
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
            .update(requestAssignment)
            .set({ reminderOverdueSentAt: null })
            .where(eq(requestAssignment.id, row.assignment.id))
          console.error('Failed to send overdue photographer reminder:', error)
        }
        continue
      }

      if (kind === 'overdue_staff') {
        if (staffRecipients === null) {
          staffRecipients = await getOverdueNotificationRecipients(database)
        }
        const targets = staffRecipients.filter(
          (r) => r.telegramChatId && r.id !== row.assignment.photographerUserId
        )
        if (targets.length === 0) {
          await database
            .update(requestAssignment)
            .set({ overdueInternalNotifiedAt: now })
            .where(
              and(
                eq(requestAssignment.id, row.assignment.id),
                isNull(requestAssignment.overdueInternalNotifiedAt)
              )
            )
          continue
        }

        if (!subBudget.take(targets.length)) break

        const claimed = await database
          .update(requestAssignment)
          .set({ overdueInternalNotifiedAt: now })
          .where(
            and(
              eq(requestAssignment.id, row.assignment.id),
              isNull(requestAssignment.overdueInternalNotifiedAt)
            )
          )
          .returning({ id: requestAssignment.id })
          .get()
        if (!claimed) continue

        let deliveredAny = false
        for (const recipient of targets) {
          if (!recipient.telegramChatId) continue
          try {
            await telegram.sendMessage(
              recipient.telegramChatId,
              `⚠️ <b>Overdue assignment — Request #${row.request.id}</b>\n\n<b>${eventTitle}</b>\nPhotographer: ${escapeHtml(handle)}\nDeadline was <b>${deadlineText}</b>.`,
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
            .update(requestAssignment)
            .set({ overdueInternalNotifiedAt: null })
            .where(eq(requestAssignment.id, row.assignment.id))
        }
      }
    }
  }

  return summary
}
