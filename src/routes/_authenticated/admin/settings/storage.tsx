import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { Page } from '@/components/admin/settings/storage'
import { adminDashboardQueries } from '@/lib/admin/dashboard-queries'
import { canAccessSettingsTab, isAdmin } from '@/lib/roles'
import { UserError } from '@/lib/user-error'

export const Route = createFileRoute('/_authenticated/admin/settings/storage')({
  beforeLoad: ({ context }) => {
    if (!canAccessSettingsTab(context.adminUser, 'storage')) {
      throw new UserError('Page not found')
    }
  },
  component: RouteComponent,
  validateSearch: z.object({
    buffer: z.string().optional(),
    buffer_error: z.string().optional(),
  }),
  loader: async ({ context }) => {
    const tasks: Promise<unknown>[] = [
      context.queryClient.ensureQueryData(adminDashboardQueries.buffer()),
    ]
    if (isAdmin(context.adminUser)) {
      tasks.push(
        context.queryClient.ensureQueryData(adminDashboardQueries.pool())
      )
    }
    try {
      await Promise.all(tasks)
    } catch (error) {
      console.error('[Settings Storage Loader] Failed to load:', error)
    }
  },
})

function RouteComponent() {
  const { adminUser } = Route.useRouteContext()
  const search = Route.useSearch()
  const canEditCap = isAdmin(adminUser)
  const { data: buffer, isFetching: bufferFetching } = useQuery(
    adminDashboardQueries.buffer()
  )
  const { data: pool } = useQuery({
    ...adminDashboardQueries.pool(),
    enabled: canEditCap,
  })

  return (
    <Page
      buffer={buffer}
      bufferLoading={bufferFetching && buffer === undefined}
      pool={pool}
      canEditCap={canEditCap}
      connected={search.buffer === 'connected'}
      connectError={search.buffer_error}
    />
  )
}
