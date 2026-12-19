import * as React from 'react'
import { isPast } from 'date-fns'
import {
  Calendar,
  ChevronRight,
  Clock,
  Gift,
  MapPin,
  User,
  Users,
} from 'lucide-react'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  RequestStatusBadge,
  type RequestBadgeStatus,
} from '@/components/shared/request-status-badge'
import { formatDate } from '@/lib/format'
import { cn } from '@/lib/utils'

interface RequestCollapsibleRowProps {
  requestId: number
  eventName: string
  organization: string
  eventDate: string
  eventTime: string
  status: RequestBadgeStatus
  assignedCount: number
  photographersNeeded: number
  isOverdue?: boolean
  quickAction?: React.ReactNode
  children: React.ReactNode
  className?: string
}

export function RequestCollapsibleRow({
  requestId,
  eventName,
  organization,
  eventDate,
  eventTime,
  status,
  assignedCount,
  photographersNeeded,
  isOverdue = false,
  quickAction,
  children,
  className,
}: RequestCollapsibleRowProps) {
  return (
    <Collapsible
      className={cn(
        'rounded-md border bg-card transition-shadow',
        'data-[state=open]:ring-2 data-[state=open]:ring-primary/40',
        className
      )}
    >
      <CollapsibleTrigger asChild>
        <div
          role="button"
          tabIndex={0}
          className="group flex cursor-pointer items-center gap-2 px-4 py-3 transition-colors hover:bg-muted/50 sm:gap-3"
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-1.5">
              <span className="shrink-0 text-xs font-normal tabular-nums text-muted-foreground">
                #{requestId}
              </span>
              <span className="truncate font-medium">{eventName}</span>
            </div>
            <div className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
              <span className="truncate">{organization}</span>
              <span className="shrink-0 sm:hidden">·</span>
              <span className="shrink-0 tabular-nums sm:hidden">
                {formatDate(eventDate)}
              </span>
            </div>
          </div>

          <div
            className={cn(
              'ml-auto hidden shrink-0 items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-xs tabular-nums sm:flex',
              isOverdue && 'bg-destructive/10'
            )}
          >
            <Calendar className="h-3 w-3 shrink-0 text-muted-foreground" />
            <span className="text-muted-foreground">
              {formatDate(eventDate)}
            </span>
            <span
              className={cn('font-medium', isOverdue && 'text-destructive')}
            >
              {eventTime}
            </span>
          </div>

          <div
            className="hidden shrink-0 items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs tabular-nums text-muted-foreground md:flex"
            title={`${assignedCount} of ${photographersNeeded} photographers assigned`}
          >
            <Users className="h-3 w-3 shrink-0" />
            <span>
              {assignedCount}/{photographersNeeded}
            </span>
          </div>

          <RequestStatusBadge status={status} mobileDot />

          {quickAction && (
            <div
              className="shrink-0"
              onClick={(event) => event.stopPropagation()}
              onKeyDown={(event) => event.stopPropagation()}
            >
              {quickAction}
            </div>
          )}

          <ChevronRight className="w-4 shrink-0 transition-transform group-data-[state=open]:rotate-90" />
        </div>
      </CollapsibleTrigger>
      <CollapsibleContent>{children}</CollapsibleContent>
    </Collapsible>
  )
}

interface RequestCollapsibleDetailsProps {
  eventDate: string
  eventTime: string
  location: string
  reward: string
  deadline: string
  isDeadlineOverdue?: boolean
  photographersNeeded: number
  assignedPhotographers: string[]
  customerName?: string
  customerHandle?: string
  metaLine?: string
  footer?: React.ReactNode
}

export function isRequestDeadlineOverdue(
  deadlineIso: string,
  status: RequestBadgeStatus
): boolean {
  if (
    status === 'published' ||
    status === 'cancelled' ||
    status === 'replaced' ||
    status === 'submitted' ||
    status === 'quality_approved'
  ) {
    return false
  }
  const time = Date.parse(deadlineIso)
  if (Number.isNaN(time)) return false
  return isPast(new Date(time))
}

export function RequestCollapsibleDetails({
  eventDate,
  eventTime,
  location,
  reward,
  deadline,
  isDeadlineOverdue = false,
  photographersNeeded,
  assignedPhotographers,
  customerName,
  customerHandle,
  metaLine,
  footer,
}: RequestCollapsibleDetailsProps) {
  return (
    <div className="space-y-4 border-t px-4 py-4">
      <div className="grid gap-2.5 rounded-md border bg-card px-3 py-3 text-sm sm:grid-cols-2">
        <div className="flex items-start gap-2">
          <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <span className="text-xs text-muted-foreground">Event date</span>
            <div className="font-medium tabular-nums">
              {formatDate(eventDate)} · {eventTime}
            </div>
          </div>
        </div>

        <div className="flex items-start gap-2">
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <span className="text-xs text-muted-foreground">
              Album deadline
            </span>
            <div
              className={cn(
                'font-medium tabular-nums',
                isDeadlineOverdue && 'text-destructive'
              )}
            >
              {formatDate(deadline)}
              {isDeadlineOverdue && ' (Overdue)'}
            </div>
          </div>
        </div>

        <div className="flex items-start gap-2">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <span className="text-xs text-muted-foreground">Location</span>
            <div className="break-words">{location}</div>
          </div>
        </div>

        <div className="flex items-start gap-2">
          <Gift className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <span className="text-xs text-muted-foreground">Reward</span>
            <div className="break-words">{reward}</div>
          </div>
        </div>

        <div className="flex items-start gap-2">
          <Users className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <span className="text-xs text-muted-foreground">
              Photographers ({assignedPhotographers.length}/
              {photographersNeeded})
            </span>
            <div className="break-words">
              {assignedPhotographers.length > 0
                ? assignedPhotographers.join(', ')
                : 'None assigned yet'}
            </div>
          </div>
        </div>

        {(customerName || customerHandle) && (
          <div className="flex items-start gap-2">
            <User className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0">
              <span className="text-xs text-muted-foreground">Customer</span>
              <div className="break-words">
                {customerHandle && customerHandle !== customerName
                  ? `${customerName} (${customerHandle})`
                  : customerHandle || customerName}
              </div>
            </div>
          </div>
        )}
      </div>

      {metaLine && <p className="text-xs text-muted-foreground">{metaLine}</p>}

      {footer && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          {footer}
        </div>
      )}
    </div>
  )
}
