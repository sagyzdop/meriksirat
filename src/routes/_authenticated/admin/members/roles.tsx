import { createFileRoute, useRouterState } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Page } from '@/components/admin/members/roles'
import { isAdmin, roleQueries } from '@/lib/roles'
import { UserError } from '@/lib/user-error'

export const Route = createFileRoute('/_authenticated/admin/members/roles')({
  beforeLoad: ({ context }) => {
    if (!isAdmin(context.adminUser)) {
      throw new UserError('Page not found')
    }
  },
  loader: async ({ context }) => {
    try {
      await context.queryClient.ensureQueryData(roleQueries.list())
    } catch (error) {
      console.error('[Roles Route Loader] Failed to load roles:', error)
    }
  },
  component: RouteComponent,
})

function RouteComponent() {
  const { data: roles = [], isFetching } = useQuery(roleQueries.list())
  const isRouterPending = useRouterState({
    select: (state) => state.status === 'pending',
  })

  return <Page roles={roles} isLoading={isRouterPending || isFetching} />
}
