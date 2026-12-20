import { describe, expect, it } from 'vitest'
import {
  effectivePermissions,
  hasPermission,
  MANAGER_PERMISSIONS,
  PERMISSIONS,
} from '@/lib/roles/permissions'
import { nextReviewStatus } from '@/lib/albums/review-status'
import { semesterRange, semesterAt, belowMinimumEnabled } from '@/lib/semesters'

describe('role compatibility', () => {
  it('retains a legacy manager’s permissions including nonmember legacy rows without granting review', () => {
    for (const isMember of [false, true]) {
      const permissions = effectivePermissions(
        { role: 'manager', isMember },
        []
      )
      expect(permissions).toEqual(
        expect.arrayContaining([...MANAGER_PERMISSIONS])
      )
      expect(permissions).not.toContain('canManageRequests')
      expect(permissions).not.toContain('canReviewAlbums')
      expect(hasPermission({ role: 'manager' }, 'canManageEquipment')).toBe(
        true
      )
      expect(hasPermission({ role: 'manager' }, 'canManageRequests')).toBe(
        false
      )
    }
  })
  it('combines grants for members, exposes stats routes, and reserves admin fallback', () => {
    const permissions = effectivePermissions(
      { role: 'manager', isMember: true },
      [['canReviewAlbums'], ['canManageRequests']]
    )
    expect(permissions).toEqual(
      expect.arrayContaining([
        ...MANAGER_PERMISSIONS,
        'canReviewAlbums',
        'canManageRequests',
      ])
    )
    expect(
      effectivePermissions({ role: 'user', isMember: false }, [
        ['canManageRequests'],
      ])
    ).toEqual([])
    expect(
      effectivePermissions({ role: 'user', isMember: true }, [
        ['canViewMemberStats'],
      ])
    ).toContain('canViewMembers')
    expect(
      effectivePermissions({ role: 'admin', isMember: false }, [])
    ).toEqual(PERMISSIONS)
  })
})

describe('album review and semester rule', () => {
  it('does not let a reviewer review their co-authored album, except the system admin', () => {
    expect(
      nextReviewStatus('awaiting_review', 'approve', {
        isOwner: false,
        isAuthor: true,
        canReview: true,
        canPublish: false,
      })
    ).toBeNull()
    expect(
      nextReviewStatus('awaiting_review', 'approve', {
        isOwner: false,
        isAuthor: true,
        canReview: true,
        canPublish: false,
        isAdmin: true,
      })
    ).toBe('approved')
    expect(
      nextReviewStatus('approved', 'publish', {
        isOwner: false,
        canReview: false,
        canPublish: true,
      })
    ).toBe('approved')
  })
  it('calculates half-open semester ranges by Almaty local midnight', () => {
    expect(semesterRange(2027, 'Spring').start.toISOString()).toBe(
      '2026-12-31T19:00:00.000Z'
    )
    expect(semesterAt(new Date('2027-05-31T19:00:00Z')).semester).toBe('Summer')
    expect(semesterRange(2027, 'Summer').end.toISOString()).toBe(
      '2027-07-31T19:00:00.000Z'
    )
    expect(belowMinimumEnabled('Summer', 3)).toBe(false)
    expect(belowMinimumEnabled('Fall', 0)).toBe(false)
    expect(belowMinimumEnabled('Fall', 3)).toBe(true)
  })
})
