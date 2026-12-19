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
    color:
      'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-900/50 dark:text-slate-300 dark:border-slate-700',
    dot: 'bg-slate-400',
  },
  partially_taken: {
    label: 'Partially assigned',
    color:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
    dot: 'bg-amber-500',
  },
  taken: {
    label: 'Assigned',
    color:
      'bg-green-50 text-green-700 border-green-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
    dot: 'bg-emerald-500',
  },
  submitted: {
    label: 'Submitted',
    color:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800',
    dot: 'bg-blue-500',
  },
  revision_required: {
    label: 'Revision required',
    color:
      'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800',
    dot: 'bg-orange-500',
  },
  quality_approved: {
    label: 'Quality approved',
    color:
      'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800',
    dot: 'bg-purple-500',
  },
  published: {
    label: 'Published',
    color:
      'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800',
    dot: 'bg-teal-500',
  },
  replaced: {
    label: 'Replaced',
    color:
      'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-900/50 dark:text-slate-300 dark:border-slate-700',
    dot: 'bg-slate-400',
  },
  cancelled: {
    label: 'Cancelled',
    color:
      'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800',
    dot: 'bg-red-500',
  },
}

export function getRequestStatusConfig(
  status: RequestBadgeStatus
): RequestStatusConfigEntry {
  return requestStatusConfig[status] ?? requestStatusConfig.pending
}

function makeDotIcon(dotClass: string) {
  return function StatusDotIcon({ className }: { className?: string }) {
    return (
      <span
        className={cn('inline-flex items-center justify-center', className)}
        aria-hidden="true"
      >
        <span className={cn('size-2 rounded-full', dotClass)} />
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
  mobileDot?: boolean
  className?: string
}

export function RequestStatusBadge({
  status,
  mobileDot = false,
  className,
}: RequestStatusBadgeProps) {
  const config = getRequestStatusConfig(status)

  return (
    <Badge
      variant="outline"
      className={cn(
        'h-6 shrink-0 gap-1.5 rounded-full px-2.5 text-xs font-medium',
        config.color,
        className
      )}
      title={config.label}
    >
      <span
        className={cn('size-2 shrink-0 rounded-full', config.dot)}
        aria-hidden="true"
      />
      <span className={cn(mobileDot && 'hidden sm:inline')}>
        {config.label}
      </span>
    </Badge>
  )
}
