import { z } from 'zod'

export const LEGACY_MANAGER_PERMISSIONS = [
  'canManageEquipment',
  'canManageBookings',
  'canManageMembers',
  'canManageAlbums',
  'canManageStorage',
  'canManageSettings',
] as const

export const REQUEST_AND_EDITORIAL_PERMISSIONS = [
  'canManageRequests',
  'canReviewAlbums',
  'canApprovePublication',
  'canReceiveWeeklyReport',
] as const

export const PERMISSIONS = [
  ...LEGACY_MANAGER_PERMISSIONS,
  ...REQUEST_AND_EDITORIAL_PERMISSIONS,
] as const

export type Permission = (typeof PERMISSIONS)[number]

export const PermissionSchema = z.enum(PERMISSIONS)

export const PERMISSION_SET: ReadonlySet<string> = new Set(PERMISSIONS)

export type PermissionGroup = 'club' | 'requests'

export interface PermissionDefinition {
  key: Permission
  label: string
  description: string
  group: PermissionGroup
}

export const PERMISSION_DEFINITIONS: readonly PermissionDefinition[] = [
  {
    key: 'canManageEquipment',
    label: 'Manage equipment',
    description: 'Create, edit and organize equipment catalog and categories.',
    group: 'club',
  },
  {
    key: 'canManageBookings',
    label: 'Manage bookings',
    description: 'Oversee bookings, edit times, extend and override statuses.',
    group: 'club',
  },
  {
    key: 'canManageMembers',
    label: 'Manage members',
    description:
      'View member directory, edit clearance and status, birthdays, violations and exports.',
    group: 'club',
  },
  {
    key: 'canManageAlbums',
    label: 'Manage albums',
    description:
      'Act as an album manager on any album, schedule or cancel deletion and export albums.',
    group: 'club',
  },
  {
    key: 'canManageStorage',
    label: 'Manage storage',
    description:
      'View flamekeepers, pool and buffer status, and offload or move albums to the buffer.',
    group: 'club',
  },
  {
    key: 'canManageSettings',
    label: 'Manage settings',
    description:
      'Edit general club settings, operating hours and album policies.',
    group: 'club',
  },
  {
    key: 'canManageRequests',
    label: 'Manage requests',
    description:
      'Manage photography requests, photographers, deadlines, closing/reopening (including off-platform semester credit), and overdue alerts.',
    group: 'requests',
  },
  {
    key: 'canReviewAlbums',
    label: 'Review album quality',
    description:
      'Check submitted albums for quality: approve quality or request revisions with feedback and deadline updates.',
    group: 'requests',
  },
  {
    key: 'canApprovePublication',
    label: 'Publish & credit albums',
    description:
      'Control website listing, semester-total counting, co-author confirmation, and Telegram posting for quality-approved albums.',
    group: 'requests',
  },
  {
    key: 'canReceiveWeeklyReport',
    label: 'Receive weekly report',
    description: 'Receive the Sunday weekly club activity report on Telegram.',
    group: 'requests',
  },
] as const

export const PERMISSION_MAP: Readonly<
  Record<Permission, PermissionDefinition>
> = Object.fromEntries(
  PERMISSION_DEFINITIONS.map((def) => [def.key, def])
) as Record<Permission, PermissionDefinition>

export const ADMIN_UI_PERMISSIONS: readonly Permission[] = [
  'canManageEquipment',
  'canManageBookings',
  'canManageMembers',
  'canManageAlbums',
  'canManageStorage',
  'canManageSettings',
  'canManageRequests',
  'canReviewAlbums',
  'canApprovePublication',
] as const

export const DASHBOARD_PERMISSIONS: readonly Permission[] = [
  'canManageBookings',
  'canManageAlbums',
  'canManageMembers',
  'canManageStorage',
] as const

export type SystemRole = 'user' | 'admin'

export interface AssignedRole {
  id: number
  name: string
}

export interface PermissionSubject {
  role?: string | null
  permissions?: readonly Permission[] | null
}

export function isAdmin(
  subject: PermissionSubject | null | undefined
): boolean {
  return subject?.role === 'admin'
}

export function hasPermission(
  subject: PermissionSubject | null | undefined,
  permission: Permission
): boolean {
  if (!subject) return false
  if (isAdmin(subject)) return true
  return subject.permissions?.includes(permission) ?? false
}

export function hasAnyPermission(
  subject: PermissionSubject | null | undefined,
  permissions: readonly Permission[]
): boolean {
  if (!subject) return false
  if (isAdmin(subject)) return true
  if (!subject.permissions?.length) return false
  return permissions.some((p) => subject.permissions!.includes(p))
}

export function canAccessAdmin(
  subject: PermissionSubject | null | undefined
): boolean {
  return hasAnyPermission(subject, ADMIN_UI_PERMISSIONS)
}

export function canAccessDashboard(
  subject: PermissionSubject | null | undefined
): boolean {
  return isAdmin(subject) || hasAnyPermission(subject, DASHBOARD_PERMISSIONS)
}

export type DashboardTabPath =
  | '/admin/dashboard/bookings'
  | '/admin/dashboard/albums'
  | '/admin/dashboard/members'
  | '/admin/dashboard/flamekeepers'
  | '/admin/dashboard/storage'

export const DASHBOARD_TABS: ReadonlyArray<{
  value: 'bookings' | 'albums' | 'members' | 'flamekeepers' | 'storage'
  label: string
  to: DashboardTabPath
  permission: Permission
}> = [
  {
    value: 'bookings',
    label: 'Bookings',
    to: '/admin/dashboard/bookings',
    permission: 'canManageBookings',
  },
  {
    value: 'albums',
    label: 'Albums',
    to: '/admin/dashboard/albums',
    permission: 'canManageAlbums',
  },
  {
    value: 'members',
    label: 'Members',
    to: '/admin/dashboard/members',
    permission: 'canManageMembers',
  },
  {
    value: 'flamekeepers',
    label: 'Flamekeepers',
    to: '/admin/dashboard/flamekeepers',
    permission: 'canManageStorage',
  },
  {
    value: 'storage',
    label: 'Storage',
    to: '/admin/dashboard/storage',
    permission: 'canManageStorage',
  },
] as const

export function firstDashboardPath(
  subject: PermissionSubject | null | undefined
): DashboardTabPath | null {
  const match = DASHBOARD_TABS.find((tab) =>
    hasPermission(subject, tab.permission)
  )
  return match?.to ?? null
}

export type SettingsTabPath =
  | '/admin/settings/bookings'
  | '/admin/settings/albums'
  | '/admin/settings/members'
  | '/admin/settings/flamekeepers'
  | '/admin/settings/storage'

export const SETTINGS_TABS: ReadonlyArray<{
  value: 'bookings' | 'albums' | 'members' | 'flamekeepers' | 'storage'
  label: string
  to: SettingsTabPath
  permissions: readonly Permission[]
  allowAdminOnly?: boolean
}> = [
  {
    value: 'bookings',
    label: 'Bookings',
    to: '/admin/settings/bookings',
    permissions: ['canManageSettings'],
  },
  {
    value: 'albums',
    label: 'Albums',
    to: '/admin/settings/albums',
    permissions: ['canManageSettings'],
  },
  {
    value: 'members',
    label: 'Members',
    to: '/admin/settings/members',
    permissions: ['canManageSettings'],
    allowAdminOnly: true,
  },
  {
    value: 'flamekeepers',
    label: 'Flamekeepers',
    to: '/admin/settings/flamekeepers',
    permissions: ['canManageSettings'],
  },
  {
    value: 'storage',
    label: 'Storage',
    to: '/admin/settings/storage',
    permissions: ['canManageSettings'],
    allowAdminOnly: true,
  },
] as const

export function canAccessSettings(
  subject: PermissionSubject | null | undefined
): boolean {
  return isAdmin(subject) || hasPermission(subject, 'canManageSettings')
}

export function canAccessSettingsTab(
  subject: PermissionSubject | null | undefined,
  tabValue: (typeof SETTINGS_TABS)[number]['value']
): boolean {
  if (!subject) return false
  if (isAdmin(subject)) return true
  const tab = SETTINGS_TABS.find((item) => item.value === tabValue)
  if (!tab) return false
  return hasAnyPermission(subject, tab.permissions)
}

export function firstSettingsPath(
  subject: PermissionSubject | null | undefined
): SettingsTabPath | null {
  if (canAccessSettingsTab(subject, 'members')) {
    return '/admin/settings/members'
  }
  const match = SETTINGS_TABS.find((tab) =>
    canAccessSettingsTab(subject, tab.value)
  )
  return match?.to ?? null
}

export function normalizePermissions(raw: unknown): Permission[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<Permission>()
  const result: Permission[] = []
  for (const item of raw) {
    if (typeof item === 'string' && PERMISSION_SET.has(item)) {
      const perm = item as Permission
      if (!seen.has(perm)) {
        seen.add(perm)
        result.push(perm)
      }
    }
  }
  return result
}

export function effectivePermissions(
  rolePermissionLists: readonly (readonly unknown[] | null | undefined)[]
): Permission[] {
  const seen = new Set<Permission>()
  const result: Permission[] = []
  for (const list of rolePermissionLists) {
    for (const perm of normalizePermissions(list)) {
      if (!seen.has(perm)) {
        seen.add(perm)
        result.push(perm)
      }
    }
  }
  return result
}

export function formatUserRoles(
  systemRole: string | null | undefined,
  roles: readonly AssignedRole[] | null | undefined
): string {
  const labels: string[] = []
  if (systemRole === 'admin') labels.push('Admin')
  for (const role of roles ?? []) {
    if (role.name) labels.push(role.name)
  }
  return labels.length > 0 ? labels.join(', ') : 'Member'
}
