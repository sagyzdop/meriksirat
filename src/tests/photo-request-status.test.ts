import { describe, expect, it } from 'vitest'
import {
  canCancelPhotoRequest,
  derivePhotoRequestStatus,
  getAssignmentDisplayStatus,
  isRequestOpen,
} from '@/lib/requests/status'

describe('derivePhotoRequestStatus', () => {
  it('keeps a request pending until all photographer slots are filled', () => {
    const input = {
      cancelledAt: null,
      completedAt: null,
      rejectedAt: null,
      photographersNeeded: 2,
    }
    expect(derivePhotoRequestStatus(input)).toBe('pending')
    expect(
      derivePhotoRequestStatus({ ...input, activeAssignmentCount: 1 })
    ).toBe('pending')
    expect(
      derivePhotoRequestStatus({ ...input, activeAssignmentCount: 2 })
    ).toBe('taken')
  })

  it('derives closure independently of any album review data or count', () => {
    const closedAt = new Date('2026-12-18T12:00:00Z')
    const row = {
      photographersNeeded: 2,
      activeAssignmentCount: 1,
      albumReviewStatuses: ['approved'],
    }
    expect(derivePhotoRequestStatus(row)).toBe('pending')
    expect(derivePhotoRequestStatus({ ...row, completedAt: closedAt })).toBe(
      'completed'
    )
    expect(derivePhotoRequestStatus({ ...row, rejectedAt: closedAt })).toBe(
      'rejected'
    )
    expect(derivePhotoRequestStatus({ ...row, cancelledAt: closedAt })).toBe(
      'cancelled'
    )
  })

  it('preserves assignment history while reflecting closure', () => {
    expect(getAssignmentDisplayStatus('replaced', 'completed')).toBe('replaced')
    expect(getAssignmentDisplayStatus('cancelled', 'rejected')).toBe('rejected')
    expect(getAssignmentDisplayStatus('assigned', 'completed')).toBe(
      'completed'
    )
    expect(getAssignmentDisplayStatus('assigned', 'pending')).toBe('pending')
    expect(isRequestOpen({ completedAt: new Date() })).toBe(false)
  })
})

describe('canCancelPhotoRequest', () => {
  it('allows cancellation only while pending or taken', () => {
    expect(canCancelPhotoRequest('pending')).toBe(true)
    expect(canCancelPhotoRequest('taken')).toBe(true)
    expect(canCancelPhotoRequest('completed')).toBe(false)
    expect(canCancelPhotoRequest('rejected')).toBe(false)
    expect(canCancelPhotoRequest('cancelled')).toBe(false)
  })
})
