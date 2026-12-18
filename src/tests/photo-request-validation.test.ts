import { describe, expect, it } from 'vitest'
import {
  computeDefaultDeadline,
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
    expect(parseEventTime('18:00 - 21:00')).toEqual({
      ok: true,
      value: '18:00 - 21:00',
    })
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
