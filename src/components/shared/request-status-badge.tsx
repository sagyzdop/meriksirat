import { Badge } from '@/components/ui/badge'
import {
  MY_REQUEST_DISPLAY_STATUSES,
  PHOTO_REQUEST_STATUSES,
  type MyRequestDisplayStatus,
  type PhotoRequestStatus,
} from '@/lib/requests/status'
import { cn } from '@/lib/utils'

export type RequestBadgeStatus = PhotoRequestStatus | MyRequestDisplayStatus

export interface RequestStatusConfigEntry {
  label: string
  color: string
  dot: string
}

export const requestStatusConfig: Record<
  RequestBadgeStatus,
  RequestStatusConfigEntry
> = {
  pending: {
    label: 'Pending',
    color: 'bg-warning-subtle text-warning border-warning',
    dot: 'bg-warning',
  },
  taken: {
    label: 'Taken',
    color: 'bg-info-subtle text-info border-info',
    dot: 'bg-info',
  },
  completed: {
    label: 'Completed',
    color: 'bg-success-subtle text-success border-success',
    dot: 'bg-success',
  },
  rejected: {
    label: 'Rejected',
    color: 'bg-destructive-subtle text-destructive border-destructive',
    dot: 'bg-destructive',
  },
  replaced: {
    label: 'Replaced',
    color: 'bg-muted text-muted-foreground border-border',
    dot: 'bg-muted-foreground',
  },
  cancelled: {
    label: 'Cancelled',
    color: 'bg-destructive-subtle text-destructive border-destructive',
    dot: 'bg-destructive',
  },
}

export function getRequestStatusConfig(
  status: RequestBadgeStatus
): RequestStatusConfigEntry {
  return requestStatusConfig[status] ?? requestStatusConfig.pending
}

export function formatRequestStatusBadgeLabel(
  status: RequestBadgeStatus,
  photographerCount?: number,
  photographersNeeded?: number
): string {
  const hasSlots =
    photographerCount !== undefined &&
    photographersNeeded !== undefined &&
    photographersNeeded > 0
  if (hasSlots) {
    if (status === 'pending') {
      return `${photographerCount}/${photographersNeeded} pending`
    }
    if (status === 'taken') {
      return `${photographerCount}/${photographersNeeded} taken`
    }
  }
  return getRequestStatusConfig(status).label
}

function makeDotIcon(dotClass: string) {
  return function StatusDotIcon({ className }: { className?: string }) {
    return (
      <span
        className={cn('inline-flex items-center justify-center', className)}
        aria-hidden="true"
      >
        <span className={cn('size-1.5 rounded-full', dotClass)} />
      </span>
    )
  }
}

export const REQUEST_STATUS_FILTER_OPTIONS = PHOTO_REQUEST_STATUSES.map(
  (status) => ({
    value: status,
    label: requestStatusConfig[status].label,
    icon: makeDotIcon(requestStatusConfig[status].dot),
  })
)

export const MY_REQUEST_STATUS_FILTER_OPTIONS = MY_REQUEST_DISPLAY_STATUSES.map(
  (status) => ({
    value: status,
    label: requestStatusConfig[status].label,
    icon: makeDotIcon(requestStatusConfig[status].dot),
  })
)

interface RequestStatusBadgeProps {
  status: RequestBadgeStatus
  photographerCount?: number
  photographersNeeded?: number
  mobileDot?: boolean
  className?: string
}

export function RequestStatusBadge({
  status,
  photographerCount,
  photographersNeeded,
  mobileDot = false,
  className,
}: RequestStatusBadgeProps) {
  const config = getRequestStatusConfig(status)
  const label = formatRequestStatusBadgeLabel(
    status,
    photographerCount,
    photographersNeeded
  )
  const hasSlotFraction =
    photographerCount !== undefined &&
    photographersNeeded !== undefined &&
    photographersNeeded > 0 &&
    (status === 'pending' || status === 'taken')

  return (
    <Badge
      variant="outline"
      className={cn(
        'h-6 shrink-0 gap-1.5 rounded-full px-2.5 text-xs font-medium tabular-nums',
        config.color,
        className
      )}
      title={label}
    >
      <span
        className={cn('size-1.5 shrink-0 rounded-full', config.dot)}
        aria-hidden="true"
      />
      {mobileDot && hasSlotFraction ? (
        <>
          <span className="sm:hidden">
            {photographerCount}/{photographersNeeded}
          </span>
          <span className="hidden sm:inline">{label}</span>
        </>
      ) : (
        <span className={cn(mobileDot && 'hidden sm:inline')}>{label}</span>
      )}
    </Badge>
  )
}
