import { createFileRoute, useRouterState } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Page } from '@/components/admin/members/index'
import { usersQueries } from '@/lib/user'
import { hasPermission, isAdmin, roleQueries } from '@/lib/roles'
import { numberArrayParam, stringArrayParam } from '@/lib/search-params'
import { UserError } from '@/lib/user-error'
import { z } from 'zod'

const searchSchema = z.object({
  role: stringArrayParam(z.string()),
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
  beforeLoad: ({ context }) => {
    if (!hasPermission(context.adminUser, 'canManageMembers')) {
      throw new UserError('Page not found')
    }
  },
  component: RouteComponent,
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ search }),
  loader: async ({ deps, context }) => {
    try {
      await Promise.all([
        context.queryClient.ensureQueryData(
          usersQueries.adminList(deps.search)
        ),
        context.queryClient.ensureQueryData(roleQueries.list()),
      ])
    } catch (error) {
      console.error('[Users Route Loader] Failed to load users:', error)
    }
  },
})

function RouteComponent() {
  const search = Route.useSearch()
  const { adminUser } = Route.useRouteContext()
  const { data, isFetching } = useQuery(usersQueries.adminList(search))
  const { data: availableRoles = [] } = useQuery(roleQueries.list())
  const isRouterPending = useRouterState({
    select: (state) => state.status === 'pending',
  })

  return (
    <Page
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
      availableRoles={availableRoles}
      canManageRoles={isAdmin(adminUser)}
      viewerId={adminUser?.id}
      isLoading={isRouterPending || isFetching}
    />
  )
}
