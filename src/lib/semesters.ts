import { toCalendarDateTime } from './club-time'

export const SEMESTERS = ['Spring', 'Summer', 'Fall'] as const
export type Semester = (typeof SEMESTERS)[number]
export interface DateRange {
  start: Date
  end: Date
}

function dateFromIso(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new RangeError('Invalid date')
  const date = new Date(value + 'T00:00:00Z')
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value)
    throw new RangeError('Invalid date')
  return date
}

// Finds the instant that formats as midnight in the club timezone, including historical offsets.
export function clubMidnight(date: string): Date {
  const target = dateFromIso(date).getTime()
  let instant = target
  for (let i = 0; i < 4; i++) {
    const local = toCalendarDateTime(new Date(instant))
    const difference = target - new Date(local + 'Z').getTime()
    if (difference === 0) return new Date(instant)
    instant += difference
  }
  throw new RangeError('Local midnight does not exist')
}

export function semesterAt(date: Date): { year: number; semester: Semester } {
  const local = toCalendarDateTime(date)
  if (!local) throw new RangeError('Invalid date')
  const month = Number(local.slice(5, 7))
  return {
    year: Number(local.slice(0, 4)),
    semester: month <= 5 ? 'Spring' : month <= 7 ? 'Summer' : 'Fall',
  }
}

export function semesterRange(year: number, semester: Semester): DateRange {
  if (
    !Number.isInteger(year) ||
    year < 1000 ||
    year > 9998 ||
    !SEMESTERS.includes(semester)
  )
    throw new RangeError('Invalid semester')
  const start =
    semester === 'Spring' ? '01-01' : semester === 'Summer' ? '06-01' : '08-01'
  const end =
    semester === 'Spring'
      ? `${year}-06-01`
      : semester === 'Summer'
        ? `${year}-08-01`
        : `${year + 1}-01-01`
  return { start: clubMidnight(`${year}-${start}`), end: clubMidnight(end) }
}

export function customDateRange(from: string, through: string): DateRange {
  const start = clubMidnight(from)
  const following = dateFromIso(through)
  following.setUTCDate(following.getUTCDate() + 1)
  const end = clubMidnight(following.toISOString().slice(0, 10))
  if (end <= start) throw new RangeError('End date precedes start date')
  return { start, end }
}

export function belowMinimumEnabled(
  semester: Semester | null,
  minimum: number
): boolean {
  return minimum > 0 && (semester === 'Spring' || semester === 'Fall')
}
