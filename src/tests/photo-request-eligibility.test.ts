import { describe, expect, it } from 'vitest'
import {
  isEligiblePhotographer,
  normalizeTelegramUsername,
  photographerIneligibilityReason,
} from '@/lib/requests/eligibility'

describe('isEligiblePhotographer', () => {
  it('allows only active, unbanned club members', () => {
    expect(
      isEligiblePhotographer({
        isMember: true,
        status: 'Active',
        bannedAt: null,
      })
    ).toBe(true)

    expect(
      isEligiblePhotographer({
        isMember: false,
        status: 'Active',
        bannedAt: null,
      })
    ).toBe(false)

    expect(
      isEligiblePhotographer({
        isMember: true,
        status: 'Inactive',
        bannedAt: null,
      })
    ).toBe(false)

    expect(
      isEligiblePhotographer({
        isMember: true,
        status: 'Alumni',
        bannedAt: null,
      })
    ).toBe(false)

    expect(
      isEligiblePhotographer({
        isMember: true,
        status: 'Active',
        bannedAt: new Date('2026-12-01T00:00:00Z'),
      })
    ).toBe(false)
  })

  it('returns specific ineligibility reasons', () => {
    expect(
      photographerIneligibilityReason({
        isMember: true,
        status: 'Active',
        bannedAt: new Date(),
      })
    ).toContain('banned')
    expect(
      photographerIneligibilityReason({
        isMember: false,
        status: 'Active',
        bannedAt: null,
      })
    ).toContain('club members')
    expect(
      photographerIneligibilityReason({
        isMember: true,
        status: 'Alumni',
        bannedAt: null,
      })
    ).toContain('active')
  })
})

describe('normalizeTelegramUsername', () => {
  it('strips leading @ symbols, trims whitespace, and lowercases', () => {
    expect(normalizeTelegramUsername('  @@DelayRium  ')).toBe('delayrium')
    expect(normalizeTelegramUsername('alice_nu')).toBe('alice_nu')
  })
})
