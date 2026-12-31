import { describe, expect, it } from 'vitest'
import {
  computeDefaultDeadline,
  formatMinutesAsTime,
  hasRequestEventPassed,
  parseEventDate,
  parseEventName,
  parseEventTime,
  parseLocation,
  parseOrganization,
  parsePhotographersNeeded,
  parseReward,
} from '@/lib/requests/validation'

describe('parseEventDate', () => {
  const now = new Date('2026-12-18T16:00:00Z')

  it('parses DD.MM.YYYY and YYYY-MM-DD dates', () => {
    const dmy = parseEventDate('25.12.2026', now)
    expect(dmy.ok).toBe(true)
    if (dmy.ok) {
      expect(dmy.value.iso).toBe('2026-12-25')
      expect(dmy.value.date.toISOString()).toBe('2026-12-25T00:00:00.000Z')
    }

    const iso = parseEventDate('2027-01-05', now)
    expect(iso.ok).toBe(true)
    if (iso.ok) {
      expect(iso.value.iso).toBe('2027-01-05')
    }
  })

  it('allows today in Asia/Almaty timezone', () => {
    const lateUtc = new Date('2026-12-18T20:00:00Z')
    const res = parseEventDate('19.12.2026', lateUtc)
    expect(res.ok).toBe(true)
    const yesterday = parseEventDate('18.12.2026', lateUtc)
    expect(yesterday.ok).toBe(false)
  })

  it('rejects impossible calendar dates and past dates', () => {
    expect(parseEventDate('30.02.2027', now).ok).toBe(false)
    expect(parseEventDate('17.12.2026', now).ok).toBe(false)
    expect(parseEventDate('not a date', now).ok).toBe(false)
    expect(parseEventDate('01.01.2035', now).ok).toBe(false)
  })
})

describe('parseEventTime', () => {
  it('parses single 24-hour times and normalizes leading zeros', () => {
    expect(parseEventTime('9:30')).toEqual({
      ok: true,
      value: { formatted: '09:30', startMinutes: 570, endMinutes: null },
    })
    expect(parseEventTime('12:00')).toEqual({
      ok: true,
      value: { formatted: '12:00', startMinutes: 720, endMinutes: null },
    })
    expect(parseEventTime('00:00')).toEqual({
      ok: true,
      value: { formatted: '00:00', startMinutes: 0, endMinutes: null },
    })
    expect(parseEventTime('23:59')).toEqual({
      ok: true,
      value: { formatted: '23:59', startMinutes: 1439, endMinutes: null },
    })
  })

  it('parses 24-hour ranges with hyphen, en-dash, em-dash, or "to"', () => {
    expect(parseEventTime('12:00 - 14:00')).toEqual({
      ok: true,
      value: { formatted: '12:00–14:00', startMinutes: 720, endMinutes: 840 },
    })
    expect(parseEventTime('9:00–11:30')).toEqual({
      ok: true,
      value: { formatted: '09:00–11:30', startMinutes: 540, endMinutes: 690 },
    })
    expect(parseEventTime('18:00 to 21:00')).toEqual({
      ok: true,
      value: { formatted: '18:00–21:00', startMinutes: 1080, endMinutes: 1260 },
    })
    expect(parseEventTime('22:00—01:00')).toEqual({
      ok: true,
      value: { formatted: '22:00–01:00', startMinutes: 1320, endMinutes: 60 },
    })
  })

  it('rejects invalid times, non-24h formats, and zero-length ranges', () => {
    expect(parseEventTime('25:00').ok).toBe(false)
    expect(parseEventTime('12:60').ok).toBe(false)
    expect(parseEventTime('12pm').ok).toBe(false)
    expect(parseEventTime('afternoon').ok).toBe(false)
    expect(parseEventTime('14:00 - 14:00').ok).toBe(false)
    expect(parseEventTime('12:00 - 14:00 - 16:00').ok).toBe(false)
    expect(parseEventTime('').ok).toBe(false)
  })

  it('formats minutes cleanly as HH:MM', () => {
    expect(formatMinutesAsTime(0)).toBe('00:00')
    expect(formatMinutesAsTime(570)).toBe('09:30')
    expect(formatMinutesAsTime(1439)).toBe('23:59')
  })
})

describe('hasRequestEventPassed', () => {
  const eventDate = new Date('2026-12-19T00:00:00.000Z')

  it('uses end time on the event day when a same-day range is set', () => {
    // Asia/Almaty is UTC+5: 08:59Z = 13:59 Almaty, 09:00Z = 14:00 Almaty.
    const req = { eventDate, eventStartMinutes: 720, eventEndMinutes: 840 }
    expect(hasRequestEventPassed(req, new Date('2026-12-19T08:59:00Z'))).toBe(
      false
    )
    expect(hasRequestEventPassed(req, new Date('2026-12-19T09:00:00Z'))).toBe(
      true
    )
  })

  it('handles overnight ranges ending on the next day', () => {
    // 22:00–01:00 ends at Dec 20 01:00 Almaty (Dec 19 20:00Z).
    const req = { eventDate, eventStartMinutes: 1320, eventEndMinutes: 60 }
    expect(hasRequestEventPassed(req, new Date('2026-12-19T19:59:00Z'))).toBe(
      false
    )
    expect(hasRequestEventPassed(req, new Date('2026-12-19T20:00:00Z'))).toBe(
      true
    )
  })

  it('waits until end of event day when only start time or legacy text exists', () => {
    // Dec 20 00:00 Almaty = Dec 19 19:00Z.
    const startOnly = {
      eventDate,
      eventStartMinutes: 720,
      eventEndMinutes: null,
    }
    const legacy = { eventDate }
    expect(
      hasRequestEventPassed(startOnly, new Date('2026-12-19T18:59:00Z'))
    ).toBe(false)
    expect(
      hasRequestEventPassed(startOnly, new Date('2026-12-19T19:00:00Z'))
    ).toBe(true)
    expect(
      hasRequestEventPassed(legacy, new Date('2026-12-19T18:59:00Z'))
    ).toBe(false)
    expect(
      hasRequestEventPassed(legacy, new Date('2026-12-19T19:00:00Z'))
    ).toBe(true)
  })
})

describe('computeDefaultDeadline', () => {
  it('adds 14 days to eventDate', () => {
    const deadline = computeDefaultDeadline(
      new Date('2026-12-25T00:00:00.000Z')
    )
    expect(deadline.toISOString()).toBe('2027-01-08T00:00:00.000Z')
  })
})

describe('form field validators', () => {
  it('validates text fields and trims whitespace', () => {
    expect(parseEventName('  Winter   Ball  ')).toEqual({
      ok: true,
      value: 'Winter Ball',
    })
    expect(parseEventName('A').ok).toBe(false)
    expect(parseOrganization('NU Image')).toEqual({
      ok: true,
      value: 'NU Image',
    })
    expect(parseOrganization('   ').ok).toBe(false)
    expect(parseLocation('Main Hall')).toEqual({
      ok: true,
      value: 'Main Hall',
    })
    expect(parseReward('None')).toEqual({ ok: true, value: 'None' })
  })

  it('validates photographers needed from 1 to 10', () => {
    expect(parsePhotographersNeeded('3')).toEqual({ ok: true, value: 3 })
    expect(parsePhotographersNeeded('0').ok).toBe(false)
    expect(parsePhotographersNeeded('11').ok).toBe(false)
    expect(parsePhotographersNeeded('2.5').ok).toBe(false)
    expect(parsePhotographersNeeded('two').ok).toBe(false)
  })
})
