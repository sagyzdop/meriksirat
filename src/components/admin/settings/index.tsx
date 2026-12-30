import { Link, useLocation } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { PageContainer } from '@/components/layout/page-container'
import { PageHeader } from '@/components/layout/page-header'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { SETTINGS_TABS, type SettingsTabPath } from '@/lib/roles'

interface SettingsTabItem {
  value: string
  label: string
  to: SettingsTabPath
}

export function Page({
  tabs = SETTINGS_TABS,
  children,
}: {
  tabs?: readonly SettingsTabItem[]
  children: ReactNode
}) {
  const pathname = useLocation({ select: (location) => location.pathname })
  const active =
    pathname.split('/').filter(Boolean).pop() ?? tabs[0]?.value ?? 'members'

  return (
    <PageContainer>
      <PageHeader title="Settings" />
      <Tabs value={active} className="mb-6">
        <div className="overflow-x-auto">
          <TabsList variant="line">
            {tabs.map((tab) => (
              <TabsTrigger key={tab.value} value={tab.value} asChild>
                <Link to={tab.to}>{tab.label}</Link>
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
      </Tabs>
      <div className="max-w-2xl space-y-6">{children}</div>
    </PageContainer>
  )
}
