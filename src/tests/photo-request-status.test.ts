import { describe, expect, it } from 'vitest'
import {
  canCancelPhotoRequest,
  derivePhotoRequestStatus,
} from '@/lib/requests/status'

describe('derivePhotoRequestStatus', () => {
  it('returns pending when no assignments or albums exist', () => {
    expect(
      derivePhotoRequestStatus({
        cancelledAt: null,
        photographersNeeded: 2,
      })
    ).toBe('pending')
  })

  it('distinguishes partially_taken and taken from active assignments', () => {
    expect(
      derivePhotoRequestStatus({
        cancelledAt: null,
        photographersNeeded: 2,
        activeAssignmentCount: 1,
      })
    ).toBe('partially_taken')

    expect(
      derivePhotoRequestStatus({
        cancelledAt: null,
        photographersNeeded: 2,
        activeAssignmentCount: 2,
      })
    ).toBe('taken')
  })

  it('derives review and publication states in precedence order', () => {
    expect(
      derivePhotoRequestStatus({
        cancelledAt: null,
        photographersNeeded: 1,
        activeAssignmentCount: 1,
        albumReviewStatuses: ['awaiting_review'],
      })
    ).toBe('submitted')

    expect(
      derivePhotoRequestStatus({
        cancelledAt: null,
        photographersNeeded: 1,
        activeAssignmentCount: 1,
        albumReviewStatuses: ['awaiting_review', 'revision_required'],
      })
    ).toBe('revision_required')

    expect(
      derivePhotoRequestStatus({
        cancelledAt: null,
        photographersNeeded: 1,
        activeAssignmentCount: 1,
        albumReviewStatuses: ['revision_required', 'approved'],
      })
    ).toBe('quality_approved')

    expect(
      derivePhotoRequestStatus({
        cancelledAt: null,
        photographersNeeded: 1,
        activeAssignmentCount: 1,
        albumReviewStatuses: ['approved', 'published'],
      })
    ).toBe('published')
  })

  it('returns cancelled whenever cancelledAt is set', () => {
    expect(
      derivePhotoRequestStatus({
        cancelledAt: new Date('2026-12-18T12:00:00Z'),
        photographersNeeded: 2,
        activeAssignmentCount: 2,
        albumReviewStatuses: ['approved'],
      })
    ).toBe('cancelled')
  })
})

describe('canCancelPhotoRequest', () => {
  it('allows cancellation at any point before published', () => {
    expect(canCancelPhotoRequest('pending')).toBe(true)
    expect(canCancelPhotoRequest('partially_taken')).toBe(true)
    expect(canCancelPhotoRequest('taken')).toBe(true)
    expect(canCancelPhotoRequest('submitted')).toBe(true)
    expect(canCancelPhotoRequest('revision_required')).toBe(true)
    expect(canCancelPhotoRequest('quality_approved')).toBe(true)
  })

  it('blocks cancellation for published or already cancelled requests', () => {
    expect(canCancelPhotoRequest('published')).toBe(false)
    expect(canCancelPhotoRequest('cancelled')).toBe(false)
  })
})
