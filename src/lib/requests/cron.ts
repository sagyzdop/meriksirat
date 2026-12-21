import { and, eq, sql } from 'drizzle-orm'
import { db, type Database } from '@/db'
import { appState, requestAssignment, requestNotification } from '@/db/schema'
import { type Budget } from '@/lib/cron/budget'
import { toCalendarDateTime } from '@/lib/club-time'
import {
  belowMinimumEnabled,
  clubMidnight,
  semesterAt,
  semesterRange,
} from '@/lib/semesters'
import { addDateDays, weeklyReportKey } from './reminder-time'
import { dueDeadlineReminders, type DeadlineReminderKind } from './reminders'
import {
  flushRequestNotifications,
  type RequestNotificationEnv,
} from './notifications'

export interface RequestCronEnv extends RequestNotificationEnv {
  meriksirat_d1: D1Database
}

export interface DeadlineReminderRunSummary {
  checked: number
  sent3d: number
  sentDueDay: number
  sentOverdue: number
  sentOverdueStaff: number
}
const stampFields = {
  three_days: 'reminder3dSentAt',
  due_day: 'reminderDueDaySentAt',
  overdue_photographer: 'reminderOverdueSentAt',
  overdue_staff: 'overdueInternalNotifiedAt',
} as const
const stampNames = {
  three_days: 'reminder_3d_sent_at',
  due_day: 'reminder_due_day_sent_at',
  overdue_photographer: 'reminder_overdue_sent_at',
  overdue_staff: 'overdue_internal_notified_at',
} as const
const recipientPermissions = (permission: string) => sql`(u.role='admin' OR
  (u.is_member=1 AND EXISTS (SELECT 1 FROM user_role ur JOIN role r ON r.id=ur.role_id, json_each(r.permissions) p
    WHERE ur.user_id=u.id AND p.value=${permission})))`
const liveAssignment = sql`ra.status='assigned' AND r.completed_at IS NULL AND r.rejected_at IS NULL AND r.cancelled_at IS NULL
  AND photographer.is_member=1 AND photographer.status='Active' AND photographer.banned_at IS NULL
  AND photographer.telegram_chat_id IS NOT NULL AND photographer.telegram_chat_id <> ''
  AND (SELECT count(*) FROM user linked WHERE linked.telegram_chat_id=photographer.telegram_chat_id)=1
  AND NOT EXISTS (SELECT 1 FROM album a WHERE a.request_id=r.id AND a.deleted_at IS NULL
    AND a.review_status IN ('awaiting_review','approved')
    AND (a.owner_user_id=ra.photographer_user_id OR EXISTS (SELECT 1 FROM album_member am WHERE am.album_id=a.id AND am.user_id=ra.photographer_user_id)))`
function scheduleCondition(now: Date) {
  const local = toCalendarDateTime(now),
    today = local.slice(0, 10),
    hour = Number(local.slice(11, 13))
  const at = (day: string) => clubMidnight(day).getTime()
  const deadline = sql`coalesce(ra.deadline,r.default_deadline)`
  const daytime =
    hour >= 12
      ? sql`(ra.reminder_3d_sent_at IS NULL AND ${deadline} >= ${at(addDateDays(today, 3))} AND ${deadline}<${at(addDateDays(today, 4))})
    OR (ra.reminder_due_day_sent_at IS NULL AND ${deadline}>=${at(today)} AND ${deadline}<${at(addDateDays(today, 1))}) OR`
      : sql``
  return sql`(${daytime} ((ra.reminder_overdue_sent_at IS NULL OR ra.overdue_internal_notified_at IS NULL)
      AND ${deadline}<${at(hour >= 9 ? today : addDateDays(today, -1))}))`
}
type ReminderRow = {
  assignmentId: number
  requestId: number
  photographerId: string
  event: string
  photographerName: string
  deadline: number
  generation: number
  reminder3dSentAt: number | null
  reminderDueDaySentAt: number | null
  reminderOverdueSentAt: number | null
  overdueInternalNotifiedAt: number | null
}
export async function queueRequestDeadlineReminders(
  database: Database,
  budget: Budget,
  now = new Date()
): Promise<DeadlineReminderRunSummary> {
  const summary = {
    checked: 0,
    sent3d: 0,
    sentDueDay: 0,
    sentOverdue: 0,
    sentOverdueStaff: 0,
  }
  const capped = budget.sub(10)
  if (!capped.remaining()) return summary
  const rows = await database.all<ReminderRow>(sql`
    SELECT ra.id AS assignmentId,ra.request_id AS requestId,ra.photographer_user_id AS photographerId,
      r.event_name AS event,photographer.name AS photographerName,coalesce(ra.deadline,r.default_deadline) AS deadline,
      ra.reminder_generation AS generation,ra.reminder_3d_sent_at AS reminder3dSentAt,ra.reminder_due_day_sent_at AS reminderDueDaySentAt,
      ra.reminder_overdue_sent_at AS reminderOverdueSentAt,ra.overdue_internal_notified_at AS overdueInternalNotifiedAt
    FROM request_assignment ra JOIN photo_request r ON r.id=ra.request_id JOIN user photographer ON photographer.id=ra.photographer_user_id
    WHERE ${liveAssignment} AND ${scheduleCondition(now)}
    ORDER BY deadline,ra.id LIMIT ${capped.remaining()}`)
  summary.checked = rows.length
  const asDate = (value: number | null) =>
    value == null ? null : new Date(value)
  for (const row of rows) {
    const kinds = dueDeadlineReminders(
      {
        effectiveDeadline: new Date(row.deadline),
        reminder3dSentAt: asDate(row.reminder3dSentAt),
        reminderDueDaySentAt: asDate(row.reminderDueDaySentAt),
        reminderOverdueSentAt: asDate(row.reminderOverdueSentAt),
        overdueInternalNotifiedAt: asDate(row.overdueInternalNotifiedAt),
      },
      now
    )
    for (const kind of kinds) {
      if (!capped.take(1)) return summary
      const key = `reminder:${row.requestId}:${row.photographerId}:${row.assignmentId}:${row.generation}:${row.deadline}:${kind}`
      const stamp = stampFields[kind]
      const eligible = sql`EXISTS (SELECT 1 FROM request_assignment ra JOIN photo_request r ON r.id=ra.request_id
        JOIN user photographer ON photographer.id=ra.photographer_user_id WHERE ra.id=${row.assignmentId}
        AND ra.reminder_generation=${row.generation} AND coalesce(ra.deadline,r.default_deadline)=${row.deadline}
        AND ${sql.raw('ra.' + stampNames[kind])} IS NULL AND ${liveAssignment})`
      const deadline = toCalendarDateTime(new Date(row.deadline)).slice(0, 10)
      const text =
        kind === 'overdue_staff'
          ? `Overdue album: ${row.event} — ${row.photographerName}, due ${deadline}.`
          : `Album deadline for ${row.event}: ${deadline} (${kind === 'three_days' ? '3 days left' : kind === 'due_day' ? 'due today' : 'overdue'}).`
      const toStaff = kind === 'overdue_staff'
      const insert = database
        .insert(requestNotification)
        .select(
          sql`
        SELECT ${toStaff ? sql`${key + ':alert:'} || u.id` : sql`${key}`},${row.requestId},'member',u.telegram_chat_id,${text},NULL,
          'reminder',${row.photographerId},${row.generation},${now.getTime()},'pending',NULL,NULL
        FROM user u WHERE u.telegram_chat_id IS NOT NULL AND u.status='Active' AND u.banned_at IS NULL
          ${toStaff ? sql`AND u.id <>${row.photographerId} AND ${recipientPermissions('canReceiveOverdueNotifications')}` : sql`AND u.id=${row.photographerId}`}
          AND ${eligible}`
        )
        .onConflictDoNothing()
      const update = database
        .update(requestAssignment)
        .set({ [stamp]: now })
        .where(
          and(eq(requestAssignment.id, row.assignmentId), sql`${eligible}`)
        )
        .returning({ id: requestAssignment.id })
      const result = await database.batch([insert, update])
      if (result[1].length) {
        const summaryKey: Record<
          DeadlineReminderKind,
          keyof DeadlineReminderRunSummary
        > = {
          three_days: 'sent3d',
          due_day: 'sentDueDay',
          overdue_photographer: 'sentOverdue',
          overdue_staff: 'sentOverdueStaff',
        }
        summary[summaryKey[kind]]++
      }
    }
  }
  return summary
}

export async function queueWeeklyReport(
  database: Database,
  budget: Budget,
  now = new Date()
) {
  const week = weeklyReportKey(now)
  if (!week) return 0
  const capped = budget.sub(10)
  if (!capped.remaining()) return 0
  const prefix = `weekly-report:${week}:`
  const recipients = await database.all<{ id: string; chat: string }>(sql`
    SELECT u.id,u.telegram_chat_id AS chat FROM user u
    WHERE u.status='Active' AND u.banned_at IS NULL AND u.telegram_chat_id IS NOT NULL
      AND ${recipientPermissions('canReceiveWeeklyReport')}
      AND NOT EXISTS(SELECT 1 FROM app_state s WHERE s.key=${prefix}||u.id AND s.part=0)
    ORDER BY u.id LIMIT ${capped.remaining()}`)
  if (!recipients.length) return 0
  const semester = semesterAt(now)
  const { getMemberAlbumStats, readAlbumMinimum } = await import(
    '@/lib/admin/album-stats-server'
  )
  const members = await getMemberAlbumStats(
    database,
    semesterRange(semester.year, semester.semester),
    'Active'
  )
  const minimum = await readAlbumMinimum(database),
    enforce = belowMinimumEnabled(semester.semester, minimum)
  const below = enforce ? members.filter((m) => m.albumCount < minimum) : []
  const total = members.reduce((sum, m) => sum + m.albumCount, 0)
  const text = [
    `Weekly report — ${semester.semester} ${semester.year}`,
    `Active members: ${members.length}`,
    `Counting semester album credits: ${total}`,
    enforce
      ? `Meeting minimum (${minimum}): ${members.length - below.length}/${members.length}`
      : 'Semester minimum is not active.',
    ...(enforce && below.length
      ? [
          'Below minimum:',
          ...below
            .slice(0, 25)
            .map((m) => `${m.name}: ${m.albumCount}/${minimum}`),
          ...(below.length > 25
            ? [`+${below.length - 25} more — see Members → Albums.`]
            : []),
        ]
      : []),
  ]
    .join('\n')
    .slice(0, 4000)
  let queued = 0
  for (const recipient of recipients) {
    if (!capped.take(1)) break
    const id = prefix + recipient.id
    const eligible = sql`EXISTS(SELECT 1 FROM user u WHERE u.id=${recipient.id} AND u.telegram_chat_id=${recipient.chat} AND u.status='Active'
      AND u.banned_at IS NULL AND ${recipientPermissions('canReceiveWeeklyReport')})
      AND NOT EXISTS(SELECT 1 FROM app_state s WHERE s.key=${id} AND s.part=0)`
    const insert = database
      .insert(requestNotification)
      .select(
        sql`SELECT ${id},NULL,'member',${recipient.chat},${text},NULL,'weekly-report',NULL,NULL,${now.getTime()},'pending',NULL,NULL WHERE ${eligible}`
      )
      .onConflictDoNothing()
    const marker = database
      .insert(appState)
      .select(sql`SELECT ${id},0,'queued',NULL WHERE ${eligible}`)
      .onConflictDoNothing()
      .returning({ key: appState.key })
    const result = await database.batch([insert, marker])
    if (result[1].length) queued++
  }
  return queued
}
export async function sendRequestDeadlineReminders(
  env: RequestCronEnv,
  budget: Budget,
  now = new Date()
) {
  if (env.REQUEST_SHARED_PREVIEW === 'true')
    return {
      checked: 0,
      sent3d: 0,
      sentDueDay: 0,
      sentOverdue: 0,
      sentOverdueStaff: 0,
    }
  return queueRequestDeadlineReminders(db(env.meriksirat_d1), budget, now)
}
export async function sendWeeklyReport(
  env: RequestCronEnv,
  budget: Budget,
  now = new Date()
) {
  if (env.REQUEST_SHARED_PREVIEW === 'true') return 0
  return queueWeeklyReport(db(env.meriksirat_d1), budget, now)
}
export async function deliverRequestNotifications(
  env: RequestCronEnv,
  budget: Budget
) {
  if (env.REQUEST_SHARED_PREVIEW === 'true')
    return { sent: 0, simulated: 0, failed: 0, skipped: 0, pending: 0 }
  const limit = budget.takeUpTo(10)
  if (!limit) return { sent: 0 }
  return flushRequestNotifications(db(env.meriksirat_d1), env, { limit })
}
