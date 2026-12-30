import { describe, it, expect } from 'vitest'
import {
  LEGACY_MANAGER_PERMISSIONS,
  PERMISSIONS,
  canAccessAdmin,
  canAccessDashboard,
  canAccessSettings,
  canAccessSettingsTab,
  effectivePermissions,
  firstDashboardPath,
  firstSettingsPath,
  formatUserRoles,
  hasAnyPermission,
  hasPermission,
  isAdmin,
  normalizePermissions,
} from '../lib/roles/permissions'

describe('permission evaluation', () => {
  it('lets admin pass every permission and area check', () => {
    const admin = { role: 'admin', permissions: [] }
    expect(isAdmin(admin)).toBe(true)
    for (const perm of PERMISSIONS) {
      expect(hasPermission(admin, perm)).toBe(true)
    }
    expect(canAccessAdmin(admin)).toBe(true)
    expect(canAccessDashboard(admin)).toBe(true)
    expect(canAccessSettings(admin)).toBe(true)
    expect(firstDashboardPath(admin)).toBe('/admin/dashboard/bookings')
    expect(firstSettingsPath(admin)).toBe('/admin/settings/members')
  })

  it('denies every permission to a plain member with no roles', () => {
    const member = { role: 'user', permissions: [] }
    expect(isAdmin(member)).toBe(false)
    for (const perm of PERMISSIONS) {
      expect(hasPermission(member, perm)).toBe(false)
    }
    expect(canAccessAdmin(member)).toBe(false)
    expect(canAccessDashboard(member)).toBe(false)
    expect(canAccessSettings(member)).toBe(false)
    expect(firstDashboardPath(member)).toBeNull()
    expect(firstSettingsPath(member)).toBeNull()
  })

  it('grants only the permissions held by custom roles', () => {
    const reviewer = {
      role: 'user',
      permissions: ['canReviewAlbums', 'canManageEquipment'] as const,
    }
    expect(hasPermission(reviewer, 'canReviewAlbums')).toBe(true)
    expect(hasPermission(reviewer, 'canManageEquipment')).toBe(true)
    expect(hasPermission(reviewer, 'canManageMembers')).toBe(false)
    expect(
      hasAnyPermission(reviewer, ['canManageBookings', 'canManageEquipment'])
    ).toBe(true)
    expect(
      hasAnyPermission(reviewer, ['canManageBookings', 'canManageStorage'])
    ).toBe(false)
    expect(canAccessAdmin(reviewer)).toBe(true)
    expect(canAccessDashboard(reviewer)).toBe(false)
    expect(canAccessSettings(reviewer)).toBe(false)
  })

  it('keeps weekly-report-only holders out of /admin', () => {
    const recipient = {
      role: 'user',
      permissions: ['canReceiveWeeklyReport'] as const,
    }
    expect(hasPermission(recipient, 'canReceiveWeeklyReport')).toBe(true)
    expect(canAccessAdmin(recipient)).toBe(false)
    expect(canAccessDashboard(recipient)).toBe(false)
  })

  it('picks the first allowed dashboard and settings tab', () => {
    const albumsOnly = {
      role: 'user',
      permissions: ['canManageAlbums'] as const,
    }
    expect(canAccessDashboard(albumsOnly)).toBe(true)
    expect(firstDashboardPath(albumsOnly)).toBe('/admin/dashboard/albums')

    const storageOnly = {
      role: 'user',
      permissions: ['canManageStorage'] as const,
    }
    expect(firstDashboardPath(storageOnly)).toBe(
      '/admin/dashboard/flamekeepers'
    )
    expect(canAccessSettings(storageOnly)).toBe(false)

    const settingsOnly = {
      role: 'user',
      permissions: ['canManageSettings'] as const,
    }
    expect(canAccessSettings(settingsOnly)).toBe(true)
    expect(canAccessSettingsTab(settingsOnly, 'bookings')).toBe(true)
    expect(canAccessSettingsTab(settingsOnly, 'storage')).toBe(true)
    expect(firstSettingsPath(settingsOnly)).toBe('/admin/settings/members')
  })

  it('covers all six legacy manager capabilities', () => {
    expect(LEGACY_MANAGER_PERMISSIONS).toEqual([
      'canManageEquipment',
      'canManageBookings',
      'canManageMembers',
      'canManageAlbums',
      'canManageStorage',
      'canManageSettings',
    ])
  })
})

describe('normalizePermissions and effectivePermissions', () => {
  it('filters unknown entries and deduplicates permissions', () => {
    expect(
      normalizePermissions([
        'canManageEquipment',
        'canManageRoles',
        'canManageEquipment',
        123,
        null,
        'canReviewAlbums',
      ])
    ).toEqual(['canManageEquipment', 'canReviewAlbums'])
    expect(normalizePermissions('not-an-array')).toEqual([])
  })

  it('unions permissions across multiple roles', () => {
    expect(
      effectivePermissions([
        ['canReviewAlbums', 'canManageAlbums'],
        ['canManageAlbums', 'canApprovePublication'],
        null,
      ])
    ).toEqual(['canReviewAlbums', 'canManageAlbums', 'canApprovePublication'])
  })
})

describe('formatUserRoles', () => {
  it('formats admin, custom roles, combinations and plain members', () => {
    expect(formatUserRoles('user', [])).toBe('Member')
    expect(formatUserRoles('admin', [])).toBe('Admin')
    expect(
      formatUserRoles('user', [
        { id: 1, name: 'Internal' },
        { id: 2, name: 'Q&T' },
      ])
    ).toBe('Internal, Q&T')
    expect(formatUserRoles('admin', [{ id: 1, name: 'Q&T' }])).toBe(
      'Admin, Q&T'
    )
  })
})
