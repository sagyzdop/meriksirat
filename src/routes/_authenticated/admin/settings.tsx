import { Outlet, createFileRoute } from '@tanstack/react-router'
import { Page } from '@/components/admin/settings'
import { adminDashboardQueries } from '@/lib/admin/dashboard-queries'
import {
  SETTINGS_TABS,
  canAccessSettings,
  canAccessSettingsTab,
  hasPermission,
} from '@/lib/roles'
import { UserError } from '@/lib/user-error'

export const Route = createFileRoute('/_authenticated/admin/settings')({
  beforeLoad: ({ context }) => {
    if (!canAccessSettings(context.adminUser)) {
      throw new UserError('Page not found')
    }
  },
  component: RouteComponent,
  loader: async ({ context }) => {
    if (!hasPermission(context.adminUser, 'canManageSettings')) return
    try {
      await context.queryClient.ensureQueryData(
        adminDashboardQueries.settings()
      )
    } catch (error) {
      console.error('[Settings Route Loader] Failed to load settings:', error)
    }
  },
})

function RouteComponent() {
  const { adminUser } = Route.useRouteContext()
  const visibleTabs = SETTINGS_TABS.filter((tab) =>
    canAccessSettingsTab(adminUser, tab.value)
  )

  return (
    <Page tabs={visibleTabs}>
      <Outlet />
    </Page>
  )
}
