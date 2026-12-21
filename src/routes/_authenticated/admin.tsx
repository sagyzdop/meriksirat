import { createFileRoute, Outlet } from '@tanstack/react-router'
import { hasPermission, type Permission } from '@/lib/roles/permissions'
import { UserError } from '@/lib/user-error'

export const Route = createFileRoute('/_authenticated/admin')({
  beforeLoad: ({ context, location }) => {
    const { user } = context

    const path = location.pathname.replace(/\/+$/, '')
    const groups: [string, Permission[]][] = [
      ['/admin/dashboard', ['canViewDashboard']],
      ['/admin/equipment', ['canManageEquipment']],
      ['/admin/bookings', ['canManageBookings']],
      ['/admin/members/birthdays', ['canManageBirthdays']],
      ['/admin/members/violations', ['canViewMembers', 'canManageClearance']],
      [
        '/admin/members',
        [
          'canViewMembers',
          'canViewMemberStats',
          'canManageMembers',
          'canManageClearance',
        ],
      ],
      ['/admin/flamekeepers', ['canViewFlamekeepers']],
      [
        '/admin/albums',
        ['canViewAlbumsAdmin', 'canReviewAlbums', 'canApprovePublication'],
      ],
      ['/admin/settings', ['canManageSettings']],
    ]
    const group = groups.find(
      ([prefix]) => path === prefix || path.startsWith(prefix + '/')
    )
    const allowed =
      user.role === 'admin' ||
      group?.[1].some((permission) => hasPermission(user, permission))
    if (!allowed) {
      console.warn(
        `Unauthorized admin access attempt by user ${user.id} with role ${user.role || 'null'}`
      )
      throw new UserError('Page not found')
    }

    return { adminUser: user }
  },
  component: AdminLayout,
})

function AdminLayout() {
  return <Outlet />
}
