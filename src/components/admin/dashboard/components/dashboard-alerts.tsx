import { Link } from '@tanstack/react-router'
import {
  AlertTriangle,
  Bell,
  Info,
  ShieldAlert,
  type LucideIcon,
} from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import type { DashboardAlert } from '@/lib/admin/dashboard-types'
import { cn } from '@/lib/utils'

const severityConfig: Record<
  DashboardAlert['severity'],
  { icon: LucideIcon; className: string; titleClass: string }
> = {
  info: {
    icon: Info,
    className: 'border-info/40 bg-info-subtle [&>svg]:text-info',
    titleClass: 'text-info',
  },
  warning: {
    icon: AlertTriangle,
    className: 'border-warning/40 bg-warning-subtle [&>svg]:text-warning',
    titleClass: 'text-warning',
  },
  danger: {
    icon: ShieldAlert,
    className:
      'border-destructive/40 bg-destructive-subtle [&>svg]:text-destructive',
    titleClass: 'text-destructive',
  },
}

interface DashboardAlertsProps {
  alerts: DashboardAlert[]
  isLoading?: boolean
}

export function DashboardAlerts({
  alerts,
  isLoading = false,
}: DashboardAlertsProps) {
  if (isLoading && alerts.length === 0) {
    return (
      <div className="space-y-3">
        {[0, 1].map((i) => (
          <div key={i} className="flex items-start gap-3 rounded-lg border p-4">
            <Skeleton className="mt-0.5 h-4 w-4 rounded" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-full max-w-md" />
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (alerts.length === 0) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
        <Bell className="h-4 w-4" />
        All clear — no active alerts.
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {alerts.map((alert) => {
        const config = severityConfig[alert.severity]
        const Icon = config.icon
        return (
          <Alert key={alert.id} className={cn(config.className)}>
            <Icon />
            <AlertTitle className={config.titleClass}>{alert.title}</AlertTitle>
            <AlertDescription>
              <span>{alert.message}</span>
              {alert.href && (
                <Button asChild variant="link" size="sm" className="h-auto p-0">
                  <Link to={alert.href as never}>View</Link>
                </Button>
              )}
            </AlertDescription>
          </Alert>
        )
      })}
    </div>
  )
}
