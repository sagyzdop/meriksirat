export const PERMISSIONS = [
  'canManageEquipment',
  'canManageMembers',
  'canManageAlbumStorage',
  'canViewAlbumsAdmin',
  'canViewFlamekeepers',
  'canManageBirthdays',
  'canManageSettings',
  'canManageBookings',
  'canManageClearance',
  'canViewMembers',
  'canViewDashboard',
  'canManageBookingSettings',
  'canAccessBoardArea',
  'canManageRequests',
  'canReviewAlbums',
  'canApprovePublication',
  'canManageRoles',
  'canViewMemberStats',
  'canReceiveWeeklyReport',
  'canReceiveOverdueNotifications',
] as const

export type Permission = (typeof PERMISSIONS)[number]

export const MANAGER_PERMISSIONS = [
  'canManageEquipment',
  'canManageMembers',
  'canManageAlbumStorage',
  'canViewAlbumsAdmin',
  'canViewFlamekeepers',
  'canManageBirthdays',
  'canManageSettings',
  'canManageBookings',
  'canManageClearance',
  'canViewMembers',
  'canViewDashboard',
  'canManageBookingSettings',
  'canViewMemberStats',
] as const satisfies readonly Permission[]

export const PERMISSION_LABELS: Record<Permission, string> = {
  canManageEquipment: 'Manage equipment',
  canManageMembers: 'Manage member status',
  canManageAlbumStorage: 'Manage album storage',
  canViewAlbumsAdmin: 'View album administration',
  canViewFlamekeepers: 'View flamekeepers',
  canManageBirthdays: 'Manage birthdays',
  canManageSettings: 'Manage settings',
  canManageBookings: 'Manage bookings',
  canManageClearance: 'Manage member clearance',
  canViewMembers: 'View members',
  canViewDashboard: 'View dashboard',
  canManageBookingSettings: 'Manage booking settings (reserved)',
  canAccessBoardArea: 'Access board area (reserved)',
  canManageRequests: 'Manage requests',
  canReviewAlbums: 'Review albums',
  canApprovePublication: 'Approve album publication',
  canManageRoles: 'Manage roles (reserved; system admin only)',
  canViewMemberStats: 'View member album statistics',
  canReceiveWeeklyReport: 'Receive weekly report',
  canReceiveOverdueNotifications: 'Receive overdue notifications',
}

export function isPermission(value: unknown): value is Permission {
  return (
    typeof value === 'string' &&
    (PERMISSIONS as readonly string[]).includes(value)
  )
}

export function effectivePermissions(
  user: { role: string | null; isMember: boolean },
  grants: readonly (readonly unknown[])[]
): Permission[] {
  if (user.role === 'admin') return [...PERMISSIONS]
  const known = new Set<Permission>(
    user.role === 'manager' ? MANAGER_PERMISSIONS : []
  )
  if (user.isMember)
    for (const permission of grants.flat().filter(isPermission))
      known.add(permission)
  if (
    known.has('canManageClearance') ||
    known.has('canManageMembers') ||
    known.has('canManageBirthdays') ||
    known.has('canViewMemberStats')
  )
    known.add('canViewMembers')
  if (known.has('canManageAlbumStorage')) known.add('canViewAlbumsAdmin')
  return PERMISSIONS.filter((permission) => known.has(permission))
}

export function hasPermission(
  user: { role?: string | null; permissions?: readonly Permission[] },
  permission: Permission
): boolean {
  return (
    user.role === 'admin' ||
    (user.role === 'manager' &&
      (MANAGER_PERMISSIONS as readonly Permission[]).includes(permission)) ||
    user.permissions?.includes(permission) === true
  )
}

export const ADMIN_PAGE_PERMISSIONS = [
  'canManageEquipment',
  'canManageBookings',
  'canManageClearance',
  'canViewMembers',
  'canViewDashboard',
  'canManageBookingSettings',
  'canAccessBoardArea',
  'canManageRequests',
  'canReviewAlbums',
  'canApprovePublication',
  'canManageRoles',
  'canViewMemberStats',
  'canManageMembers',
  'canManageAlbumStorage',
  'canViewAlbumsAdmin',
  'canViewFlamekeepers',
  'canManageBirthdays',
  'canManageSettings',
] as const satisfies readonly Permission[]
