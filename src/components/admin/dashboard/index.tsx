import type { ReactNode } from 'react'
import { Link, useLocation } from '@tanstack/react-router'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { PageContainer } from '@/components/layout/page-container'
import { PageHeader } from '@/components/layout/page-header'
import type { DashboardAlert } from '@/lib/admin/dashboard-types'
import { DASHBOARD_TABS, type DashboardTabPath } from '@/lib/roles'
import { DashboardHeaderActions } from './components/header-actions'

interface DashboardTabItem {
  value: string
  label: string
  to: DashboardTabPath
}

interface PageProps {
  alerts: DashboardAlert[]
  alertsLoading: boolean
  canBroadcast: boolean
  tabs?: readonly DashboardTabItem[]
  children: ReactNode
}

export function Page({
  alerts,
  alertsLoading,
  canBroadcast,
  tabs = DASHBOARD_TABS,
  children,
}: PageProps) {
  const pathname = useLocation({ select: (location) => location.pathname })
  const active =
    tabs.find((tab) => pathname.startsWith(tab.to))?.value ??
    tabs[0]?.value ??
    'bookings'

  return (
    <PageContainer>
      <PageHeader
        title="Dashboard"
        actions={
          <DashboardHeaderActions
            alerts={alerts}
            alertsLoading={alertsLoading}
            canBroadcast={canBroadcast}
          />
        }
      />

      <div className="max-w-2xl space-y-6">
        <Tabs value={active}>
          <TabsList variant="line" className="max-w-full overflow-x-auto">
            {tabs.map((tab) => (
              <TabsTrigger key={tab.value} value={tab.value} asChild>
                <Link to={tab.to}>{tab.label}</Link>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        {children}
      </div>
    </PageContainer>
  )
}
