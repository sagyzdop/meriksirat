import { CLUB_TIMEZONE } from '@/lib/club-time'

export type DeadlineReminderKind =
  'three_days' | 'due_day' | 'overdue_photographer' | 'overdue_staff'

export interface ClubClockParts {
  dateIso: string
  year: number
  month: number
  day: number
  hour: number
}

export function clubClockParts(date: Date): ClubClockParts {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CLUB_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)

  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? '00'
  const year = Number(get('year'))
  const month = Number(get('month'))
  const day = Number(get('day'))
  const hour = Number(get('hour'))

  return {
    dateIso: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    year,
    month,
    day,
    hour,
  }
}

export function calendarDaysBetween(
  from: ClubClockParts,
  to: ClubClockParts
): number {
  const fromUtc = Date.UTC(from.year, from.month - 1, from.day)
  const toUtc = Date.UTC(to.year, to.month - 1, to.day)
  return Math.round((toUtc - fromUtc) / (24 * 60 * 60 * 1000))
}

export interface DeadlineReminderCandidate {
  effectiveDeadline: Date
  reminder3dSentAt: Date | null
  reminderDueDaySentAt: Date | null
  reminderOverdueSentAt: Date | null
  overdueInternalNotifiedAt: Date | null
}

export function dueDeadlineReminders(
  candidate: DeadlineReminderCandidate,
  now: Date
): DeadlineReminderKind[] {
  const nowClock = clubClockParts(now)
  const deadlineClock = clubClockParts(candidate.effectiveDeadline)
  const daysUntil = calendarDaysBetween(nowClock, deadlineClock)

  const due: DeadlineReminderKind[] = []

  if (daysUntil === 3 && nowClock.hour >= 12 && !candidate.reminder3dSentAt) {
    due.push('three_days')
  }

  if (
    daysUntil === 0 &&
    nowClock.hour >= 12 &&
    !candidate.reminderDueDaySentAt
  ) {
    due.push('due_day')
  }

  const isOverdueWindow =
    (daysUntil === -1 && nowClock.hour >= 9) || daysUntil < -1

  if (isOverdueWindow) {
    if (!candidate.reminderOverdueSentAt) {
      due.push('overdue_photographer')
    }
    if (!candidate.overdueInternalNotifiedAt) {
      due.push('overdue_staff')
    }
  }

  return due
}
