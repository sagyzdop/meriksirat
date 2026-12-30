import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Page } from '@/components/admin/settings/members'
import { adminDashboardQueries } from '@/lib/admin/dashboard-queries'
import { canAccessSettingsTab, isAdmin } from '@/lib/roles'
import { UserError } from '@/lib/user-error'

export const Route = createFileRoute('/_authenticated/admin/settings/members')({
  beforeLoad: ({ context }) => {
    if (!canAccessSettingsTab(context.adminUser, 'members')) {
      throw new UserError('Page not found')
    }
  },
  component: RouteComponent,
  loader: async ({ context }) => {
    if (!isAdmin(context.adminUser)) return
    try {
      await context.queryClient.ensureQueryData(
        adminDashboardQueries.clubCode()
      )
    } catch (error) {
      console.error('[Settings Members Loader] Failed to load:', error)
    }
  },
})

function RouteComponent() {
  const { adminUser } = Route.useRouteContext()
  const canBroadcast = isAdmin(adminUser)
  const { data: clubCode } = useQuery({
    ...adminDashboardQueries.clubCode(),
    enabled: canBroadcast,
  })

  return <Page clubCode={clubCode} canBroadcast={canBroadcast} />
}
