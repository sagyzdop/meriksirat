import { Link, useLocation } from '@tanstack/react-router'
import type { LinkProps } from '@tanstack/react-router'
import { hasPermission, type Permission } from '@/lib/roles/permissions'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

export interface AdminTab {
  label: string
  to: LinkProps['to'] & string
}

export const memberTabs: AdminTab[] = [
  { label: 'Members', to: '/admin/members' },
  { label: 'Birthdays', to: '/admin/members/birthdays' },
  { label: 'Violations', to: '/admin/members/violations' },
]

export const equipmentTabs: AdminTab[] = [
  { label: 'Equipment', to: '/admin/equipment' },
  { label: 'Categories', to: '/admin/equipment/categories' },
]

export function AdminTabs({ tabs }: { tabs: AdminTab[] }) {
  const pathname = useLocation({
    select: (location) => location.pathname.replace(/\/$/, ''),
  })
  const active = tabs.find((tab) => tab.to === pathname)?.to ?? tabs[0].to

  return (
    <Tabs value={active} className="mb-6">
      <TabsList variant="line" className="max-w-full overflow-x-auto">
        {tabs.map((tab) => (
          <TabsTrigger key={tab.to} value={tab.to} asChild>
            <Link to={tab.to}>{tab.label}</Link>
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}

export type MemberTab =
  'members' | 'albums' | 'roles' | 'birthdays' | 'violations'

export function memberTabAccess(user: {
  role?: string | null
  permissions?: readonly Permission[]
}) {
  return {
    members:
      hasPermission(user, 'canViewMembers') ||
      hasPermission(user, 'canManageClearance') ||
      hasPermission(user, 'canManageMembers'),
    albums: hasPermission(user, 'canViewMemberStats'),
    roles: user.role === 'admin',
    birthdays: hasPermission(user, 'canManageBirthdays'),
    violations:
      hasPermission(user, 'canViewMembers') ||
      hasPermission(user, 'canManageClearance'),
  }
}

export type MemberTabAccess = ReturnType<typeof memberTabAccess>

export function MemberAdminTabs({
  active,
  access,
}: {
  active: MemberTab
  access: MemberTabAccess
}) {
  return (
    <Tabs value={active} className="mb-6">
      <TabsList
        variant="line"
        className="max-w-full justify-start overflow-x-auto gap-0 sm:gap-1 [&>[data-slot=tabs-trigger]]:shrink-0 [&>[data-slot=tabs-trigger]]:px-1.5 sm:[&>[data-slot=tabs-trigger]]:px-2"
      >
        {access.members && (
          <TabsTrigger value="members" asChild>
            <Link to="/admin/members" search={{ tab: 'members' }}>
              Members
            </Link>
          </TabsTrigger>
        )}
        {access.albums && (
          <TabsTrigger value="albums" asChild>
            <Link to="/admin/members" search={{ tab: 'albums' }}>
              Albums
            </Link>
          </TabsTrigger>
        )}
        {access.roles && (
          <TabsTrigger value="roles" asChild>
            <Link to="/admin/members" search={{ tab: 'roles' }}>
              Roles
            </Link>
          </TabsTrigger>
        )}
        {access.birthdays && (
          <TabsTrigger value="birthdays" asChild>
            <Link to="/admin/members/birthdays">Birthdays</Link>
          </TabsTrigger>
        )}
        {access.violations && (
          <TabsTrigger value="violations" asChild>
            <Link to="/admin/members/violations">Violations</Link>
          </TabsTrigger>
        )}
      </TabsList>
    </Tabs>
  )
}
