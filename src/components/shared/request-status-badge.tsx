import { Badge } from '@/components/ui/badge'
import {
  ASSIGNMENT_DISPLAY_STATUSES,
  PHOTO_REQUEST_STATUSES,
  type AssignmentDisplayStatus,
  type PhotoRequestStatus,
} from '@/lib/requests/status'
import { cn } from '@/lib/utils'

export type RequestBadgeStatus = PhotoRequestStatus | AssignmentDisplayStatus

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
    color: 'bg-muted text-muted-foreground border-border',
    dot: 'bg-muted-foreground',
  },
  partially_taken: {
    label: 'Partially taken',
    color: 'bg-warning-subtle text-warning border-warning',
    dot: 'bg-warning',
  },
  taken: {
    label: 'Taken',
    color: 'bg-success-subtle text-success border-success',
    dot: 'bg-success',
  },
  submitted: {
    label: 'Submitted',
    color: 'bg-info-subtle text-info border-info',
    dot: 'bg-info',
  },
  revision_required: {
    label: 'Revision required',
    color: 'bg-warning-subtle text-warning border-warning',
    dot: 'bg-warning',
  },
  quality_approved: {
    label: 'Quality approved',
    color: 'bg-primary-subtle text-primary border-primary',
    dot: 'bg-primary',
  },
  published: {
    label: 'Published',
    color: 'bg-success-subtle text-success border-success',
    dot: 'bg-success',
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
  assignedCount?: number,
  photographersNeeded?: number
): string {
  const hasSlots =
    assignedCount !== undefined &&
    photographersNeeded !== undefined &&
    photographersNeeded > 0
  if (hasSlots) {
    if (status === 'pending') {
      return `${assignedCount}/${photographersNeeded} pending`
    }
    if (status === 'partially_taken' || status === 'taken') {
      return `${assignedCount}/${photographersNeeded} taken`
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

export const ASSIGNMENT_STATUS_FILTER_OPTIONS = ASSIGNMENT_DISPLAY_STATUSES.map(
  (status) => ({
    value: status,
    label: requestStatusConfig[status].label,
    icon: makeDotIcon(requestStatusConfig[status].dot),
  })
)

interface RequestStatusBadgeProps {
  status: RequestBadgeStatus
  assignedCount?: number
  photographersNeeded?: number
  mobileDot?: boolean
  className?: string
}

export function RequestStatusBadge({
  status,
  assignedCount,
  photographersNeeded,
  mobileDot = false,
  className,
}: RequestStatusBadgeProps) {
  const config = getRequestStatusConfig(status)
  const label = formatRequestStatusBadgeLabel(
    status,
    assignedCount,
    photographersNeeded
  )
  const hasSlotFraction =
    assignedCount !== undefined &&
    photographersNeeded !== undefined &&
    photographersNeeded > 0 &&
    (status === 'pending' || status === 'partially_taken' || status === 'taken')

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
            {assignedCount}/{photographersNeeded}
          </span>
          <span className="hidden sm:inline">{label}</span>
        </>
      ) : (
        <span className={cn(mobileDot && 'hidden sm:inline')}>{label}</span>
      )}
    </Badge>
  )
}
