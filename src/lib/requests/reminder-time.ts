import { toCalendarDateTime } from '@/lib/club-time'
import { clubMidnight } from '@/lib/semesters'

export type ReminderKind = 'threeDays' | 'due' | 'overdue'

export function addDateDays(date: string, days: number): string {
  const value = new Date(date + 'T00:00:00Z')
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

export function reminderKind(deadline: Date, now: Date): ReminderKind | null {
  const today = toCalendarDateTime(now)
  const due = toCalendarDateTime(deadline).slice(0, 10)
  if (!today || !due) return null
  const date = today.slice(0, 10)
  const hour = Number(today.slice(11, 13))
  if (date === addDateDays(due, -3) && hour >= 12) return 'threeDays'
  if (date === due && hour >= 12) return 'due'
  if (date > due && (date > addDateDays(due, 1) || hour >= 9)) return 'overdue'
  return null
}

export function revisionDeadline(
  oldDeadline: Date | null,
  proposed: string | undefined,
  now: Date
): Date {
  const today = toCalendarDateTime(now).slice(0, 10)
  if (proposed) {
    const date = clubMidnight(proposed)
    if (proposed <= today)
      throw new RangeError('Revision deadline must be a future date')
    return date
  }
  if (oldDeadline && oldDeadline >= now) return oldDeadline
  return clubMidnight(addDateDays(today, 3))
}

export function weeklyReportKey(now: Date): string | null {
  const local = toCalendarDateTime(now)
  if (!local) return null
  const day = local.slice(0, 10)
  if (
    new Date(day + 'T00:00:00Z').getUTCDay() !== 0 ||
    Number(local.slice(11, 13)) < 21
  )
    return null
  return addDateDays(day, -6)
}
