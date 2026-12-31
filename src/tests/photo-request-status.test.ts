import { describe, expect, it } from 'vitest'
import {
  canCancelPhotoRequest,
  derivePhotoRequestStatus,
  getMyRequestDisplayStatus,
  isRequestClosed,
  isRequestOpen,
} from '@/lib/requests/status'

describe('derivePhotoRequestStatus', () => {
  it('returns pending when open and slots are not all filled', () => {
    expect(
      derivePhotoRequestStatus({
        cancelledAt: null,
        completedAt: null,
        rejectedAt: null,
        photographersNeeded: 2,
      })
    ).toBe('pending')

    expect(
      derivePhotoRequestStatus({
        cancelledAt: null,
        completedAt: null,
        rejectedAt: null,
        photographersNeeded: 2,
        activePhotographerCount: 1,
      })
    ).toBe('pending')
  })

  it('returns taken once every photographer slot is filled', () => {
    expect(
      derivePhotoRequestStatus({
        cancelledAt: null,
        completedAt: null,
        rejectedAt: null,
        photographersNeeded: 2,
        activePhotographerCount: 2,
      })
    ).toBe('taken')
  })

  it('returns completed, rejected, and cancelled with closure precedence', () => {
    const now = new Date('2026-12-18T12:00:00Z')

    expect(
      derivePhotoRequestStatus({
        completedAt: now,
        photographersNeeded: 2,
        activePhotographerCount: 0,
      })
    ).toBe('completed')

    expect(
      derivePhotoRequestStatus({
        rejectedAt: now,
        completedAt: now,
        photographersNeeded: 2,
        activePhotographerCount: 2,
      })
    ).toBe('rejected')

    expect(
      derivePhotoRequestStatus({
        cancelledAt: now,
        rejectedAt: now,
        completedAt: now,
        photographersNeeded: 2,
        activePhotographerCount: 2,
      })
    ).toBe('cancelled')
  })
})

describe('isRequestOpen / isRequestClosed', () => {
  it('treats requests without closure timestamps as open', () => {
    expect(isRequestOpen({})).toBe(true)
    expect(isRequestClosed({})).toBe(false)
    expect(
      isRequestOpen({ completedAt: new Date('2026-12-18T12:00:00Z') })
    ).toBe(false)
    expect(
      isRequestClosed({ rejectedAt: new Date('2026-12-18T12:00:00Z') })
    ).toBe(true)
    expect(
      isRequestClosed({ cancelledAt: new Date('2026-12-18T12:00:00Z') })
    ).toBe(true)
  })
})

describe('getMyRequestDisplayStatus', () => {
  it('shows replaced, rejected, cancelled, or request status', () => {
    expect(getMyRequestDisplayStatus('replaced', 'taken')).toBe('replaced')
    expect(getMyRequestDisplayStatus('cancelled', 'rejected')).toBe('rejected')
    expect(getMyRequestDisplayStatus('cancelled', 'cancelled')).toBe(
      'cancelled'
    )
    expect(getMyRequestDisplayStatus('assigned', 'completed')).toBe('completed')
    expect(getMyRequestDisplayStatus('assigned', 'pending')).toBe('pending')
    expect(getMyRequestDisplayStatus('assigned', 'taken')).toBe('taken')
  })
})

describe('canCancelPhotoRequest', () => {
  it('allows cancellation while request is open (pending or taken)', () => {
    expect(canCancelPhotoRequest('pending')).toBe(true)
    expect(canCancelPhotoRequest('taken')).toBe(true)
  })

  it('blocks cancellation for completed, rejected, or cancelled requests', () => {
    expect(canCancelPhotoRequest('completed')).toBe(false)
    expect(canCancelPhotoRequest('rejected')).toBe(false)
    expect(canCancelPhotoRequest('cancelled')).toBe(false)
  })
})
