import { CLUB_TIMEZONE } from '@/lib/club-time'

export type ValidationResult<T> =
  { ok: true; value: T } | { ok: false; error: string }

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

export function parseEventTime(input: string): ValidationResult<string> {
  return validateTextLength(input, 'Event time', 1, 60)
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
