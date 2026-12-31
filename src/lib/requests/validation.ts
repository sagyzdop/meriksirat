import { CLUB_TIMEZONE, toCalendarDateTime } from '@/lib/club-time'

export type ValidationResult<T> =
  { ok: true; value: T } | { ok: false; error: string }

export interface ParsedEventTime {
  formatted: string
  startMinutes: number
  endMinutes: number | null
}

const DEFAULT_DEADLINE_DAYS = 14
const MS_PER_DAY = 24 * 60 * 60 * 1000
const MAX_FUTURE_YEARS = 2

export function computeDefaultDeadline(eventDate: Date): Date {
  return new Date(eventDate.getTime() + DEFAULT_DEADLINE_DAYS * MS_PER_DAY)
}

export function todayInClubTimezone(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: CLUB_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function formatMinutesAsTime(minutes: number): string {
  const clamped = ((minutes % 1440) + 1440) % 1440
  const hours = Math.floor(clamped / 60)
  const mins = clamped % 60
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`
}

function parseClockMinutes(hourStr: string, minuteStr: string): number | null {
  const hour = Number(hourStr)
  const minute = Number(minuteStr)
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null
  return hour * 60 + minute
}

function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  const next = new Date(Date.UTC(y, m - 1, d + days))
  return next.toISOString().slice(0, 10)
}

export function hasRequestEventPassed(
  request: {
    eventDate: Date
    eventStartMinutes?: number | null
    eventEndMinutes?: number | null
  },
  now: Date = new Date()
): boolean {
  const localNow = toCalendarDateTime(now)
  if (!localNow) return false

  const nowDateIso = localNow.slice(0, 10)
  const nowMinutes =
    Number(localNow.slice(11, 13)) * 60 + Number(localNow.slice(14, 16))
  const eventDateIso = request.eventDate.toISOString().slice(0, 10)

  let endDateIso: string
  let endMinutes: number

  if (request.eventEndMinutes != null) {
    const isOvernight =
      request.eventStartMinutes != null &&
      request.eventEndMinutes <= request.eventStartMinutes
    endDateIso = isOvernight ? addDaysIso(eventDateIso, 1) : eventDateIso
    endMinutes = request.eventEndMinutes
  } else {
    endDateIso = addDaysIso(eventDateIso, 1)
    endMinutes = 0
  }

  if (nowDateIso > endDateIso) return true
  if (nowDateIso < endDateIso) return false
  return nowMinutes >= endMinutes
}

function validateTextLength(
  input: string,
  label: string,
  min: number,
  max: number
): ValidationResult<string> {
  const trimmed = input.replace(/\s+/g, ' ').trim()
  if (trimmed.length < min) {
    return {
      ok: false,
      error: `${label} is too short (minimum ${min} character${min === 1 ? '' : 's'}).`,
    }
  }
  if (trimmed.length > max) {
    return {
      ok: false,
      error: `${label} is too long (maximum ${max} characters).`,
    }
  }
  return { ok: true, value: trimmed }
}

export function parseEventName(input: string): ValidationResult<string> {
  return validateTextLength(input, 'Event name', 2, 150)
}

export function parseOrganization(input: string): ValidationResult<string> {
  return validateTextLength(input, 'Organization', 1, 120)
}

export function parseEventDate(
  input: string,
  now: Date = new Date()
): ValidationResult<{ date: Date; iso: string }> {
  const trimmed = input.trim()

  let year: number
  let month: number
  let day: number

  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  const dmyMatch = trimmed.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/)

  if (isoMatch) {
    year = Number(isoMatch[1])
    month = Number(isoMatch[2])
    day = Number(isoMatch[3])
  } else if (dmyMatch) {
    day = Number(dmyMatch[1])
    month = Number(dmyMatch[2])
    year = Number(dmyMatch[3])
  } else {
    return {
      ok: false,
      error:
        'Please enter a valid date in DD.MM.YYYY or YYYY-MM-DD format (e.g. 25.12.2026).',
    }
  }

  const utc = new Date(Date.UTC(year, month - 1, day))
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return {
      ok: false,
      error: 'That calendar date does not exist. Please check day and month.',
    }
  }

  const iso = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  const today = todayInClubTimezone(now)
  if (iso < today) {
    return {
      ok: false,
      error: `Event date cannot be in the past (today is ${today}).`,
    }
  }

  const maxYear = Number(today.slice(0, 4)) + MAX_FUTURE_YEARS
  if (year > maxYear) {
    return {
      ok: false,
      error: `Event date is too far in the future (must be in or before ${maxYear}).`,
    }
  }

  return {
    ok: true,
    value: {
      date: new Date(`${iso}T00:00:00.000Z`),
      iso,
    },
  }
}

export function parseEventTime(
  input: string
): ValidationResult<ParsedEventTime> {
  const trimmed = input.replace(/\s+/g, ' ').trim()

  const singleMatch = trimmed.match(/^(\d{1,2}):(\d{2})$/)
  if (singleMatch) {
    const startMinutes = parseClockMinutes(singleMatch[1], singleMatch[2])
    if (startMinutes === null) {
      return {
        ok: false,
        error:
          'Please enter a valid 24-hour time (00:00–23:59), e.g. 14:00 or 14:00–17:00.',
      }
    }
    return {
      ok: true,
      value: {
        formatted: formatMinutesAsTime(startMinutes),
        startMinutes,
        endMinutes: null,
      },
    }
  }

  const rangeMatch = trimmed.match(
    /^(\d{1,2}):(\d{2})\s*(?:[-–—]|to)\s*(\d{1,2}):(\d{2})$/i
  )
  if (rangeMatch) {
    const startMinutes = parseClockMinutes(rangeMatch[1], rangeMatch[2])
    const endMinutes = parseClockMinutes(rangeMatch[3], rangeMatch[4])
    if (startMinutes === null || endMinutes === null) {
      return {
        ok: false,
        error:
          'Please enter a valid 24-hour time range (00:00–23:59), e.g. 14:00–17:00.',
      }
    }
    if (startMinutes === endMinutes) {
      return {
        ok: false,
        error: 'End time must be different from start time.',
      }
    }
    return {
      ok: true,
      value: {
        formatted: `${formatMinutesAsTime(startMinutes)}–${formatMinutesAsTime(endMinutes)}`,
        startMinutes,
        endMinutes,
      },
    }
  }

  return {
    ok: false,
    error:
      'Please enter a valid 24-hour time (e.g. 14:00) or time range (e.g. 14:00–17:00).',
  }
}

export function parseLocation(input: string): ValidationResult<string> {
  return validateTextLength(input, 'Location', 2, 150)
}

export function parsePhotographersNeeded(
  input: string
): ValidationResult<number> {
  const trimmed = input.trim()
  if (!/^\d+$/.test(trimmed)) {
    return {
      ok: false,
      error: 'Please enter a whole number from 1 to 10.',
    }
  }
  const value = Number.parseInt(trimmed, 10)
  if (value < 1 || value > 10) {
    return {
      ok: false,
      error: 'Number of photographers must be between 1 and 10.',
    }
  }
  return { ok: true, value }
}

export function parseReward(input: string): ValidationResult<string> {
  return validateTextLength(input, 'Reward', 1, 200)
}
