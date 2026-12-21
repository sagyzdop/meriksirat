import { memberTabAccess } from '@/components/shared/admin-tabs'
import { hasPermission } from '@/lib/roles/permissions'
import { createFileRoute, useRouterState } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Page } from '@/components/admin/members/index'
import { usersQueries } from '@/lib/user'
import { numberArrayParam, stringArrayParam } from '@/lib/search-params'
import { z } from 'zod'

const searchSchema = z.object({
  tab: z.enum(['members', 'albums', 'roles']).optional(),
  role: stringArrayParam(z.enum(['user', 'manager', 'admin'])),
  status: stringArrayParam(z.enum(['Active', 'Inactive', 'Alumni'])),
  clearanceLevel: numberArrayParam(),
  search: z.string().optional(),
  page: z.coerce.number().default(1),
  limit: z.coerce.number().default(50),
  sortBy: z
    .enum([
      'firstName',
      'lastName',
      'email',
      'role',
      'status',
      'clearanceLevel',
      'albumCount',
      'createdAt',
    ])
    .default('firstName'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
})

export const Route = createFileRoute('/_authenticated/admin/members/')({
  component: RouteComponent,
  validateSearch: searchSchema,
  loaderDeps: ({ search: { tab, ...search } }) => ({ search, tab }),
  loader: async ({ deps, context }) => {
    if (deps.tab && deps.tab !== 'members') return
    if (
      !hasPermission(context.adminUser, 'canViewMembers') &&
      !hasPermission(context.adminUser, 'canManageClearance') &&
      !hasPermission(context.adminUser, 'canManageMembers')
    )
      return
    try {
      await context.queryClient.ensureQueryData(
        usersQueries.adminList(deps.search)
      )
    } catch (error) {
      console.error('[Users Route Loader] Failed to load users:', error)
    }
  },
})

function RouteComponent() {
  const { tab: requestedTab, ...search } = Route.useSearch()
  const { adminUser } = Route.useRouteContext()
  const tabAccess = memberTabAccess(adminUser)
  const tab =
    requestedTab && tabAccess[requestedTab]
      ? requestedTab
      : tabAccess.members
        ? 'members'
        : tabAccess.albums
          ? 'albums'
          : 'roles'
  const canViewMembers =
    hasPermission(adminUser, 'canViewMembers') ||
    hasPermission(adminUser, 'canManageClearance') ||
    hasPermission(adminUser, 'canManageMembers')
  const canViewMemberStats = hasPermission(adminUser, 'canViewMemberStats')
  const { data, isFetching } = useQuery({
    ...usersQueries.adminList(search),
    enabled: canViewMembers && tab === 'members',
  })
  const isRouterPending = useRouterState({
    select: (state) => state.status === 'pending',
  })

  return (
    <Page
      tab={tab}
      tabAccess={tabAccess}
      users={data?.users ?? []}
      pagination={
        data?.pagination ?? {
          page: 1,
          limit: 50,
          totalCount: 0,
          totalPages: 0,
        }
      }
      filters={search}
      isLoading={isRouterPending || isFetching}
      canAssignElevatedRoles={adminUser?.role === 'admin'}
      canViewMembers={canViewMembers}
      canExportMembers={hasPermission(adminUser, 'canViewMembers')}
      canViewMemberStats={canViewMemberStats}
      canManageRoles={adminUser?.role === 'admin'}
    />
  )
}
