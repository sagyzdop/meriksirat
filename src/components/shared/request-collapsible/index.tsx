import * as React from 'react'
import { isPast } from 'date-fns'
import { ChevronRight } from 'lucide-react'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Table, TableBody } from '@/components/ui/table'
import { DetailRow } from '@/components/shared/detail-row'
import { UserAvatar } from '@/components/shared/user-avatar'
import {
  RequestStatusBadge,
  type RequestBadgeStatus,
} from '@/components/shared/request-status-badge'
import { formatDate } from '@/lib/format'
import type { RequestAssignedPhotographer } from '@/lib/requests/types'
import { cn } from '@/lib/utils'

interface RequestCollapsibleRowProps {
  eventName: string
  organization: string
  note?: string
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
  eventName,
  organization,
  note,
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
    <Collapsible className={cn('border-b last:border-b-0', className)}>
      <div className="flex items-center gap-2 pr-3">
        <CollapsibleTrigger className="group grid min-w-0 flex-1 cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 px-3 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] sm:gap-x-3">
          <span className="min-w-0">
            <span className="block font-medium [overflow-wrap:anywhere]">
              {eventName}
            </span>
            <span className="block text-xs text-muted-foreground [overflow-wrap:anywhere]">
              {organization}
              <span className="sm:hidden"> · {formatDate(eventDate)}</span>
            </span>
            {note && (
              <span className="block text-xs text-muted-foreground [overflow-wrap:anywhere]">
                {note}
              </span>
            )}
          </span>

          <span className="hidden items-center gap-1.5 text-xs tabular-nums sm:flex">
            <span className="text-muted-foreground">
              {formatDate(eventDate)}
            </span>
            <span
              className={cn('font-medium', isOverdue && 'text-destructive')}
            >
              {eventTime}
            </span>
          </span>

          <span className="col-start-1 row-start-2 sm:col-start-auto sm:row-start-auto">
            <RequestStatusBadge
              status={status}
              assignedCount={assignedCount}
              photographersNeeded={photographersNeeded}
            />
          </span>

          <ChevronRight
            aria-hidden="true"
            className="col-start-2 row-span-2 row-start-1 size-4 transition-transform group-data-[state=open]:rotate-90 sm:col-start-auto sm:row-span-1 sm:row-start-auto"
          />
        </CollapsibleTrigger>
        {quickAction && <div className="shrink-0">{quickAction}</div>}
      </div>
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
  photographers: RequestAssignedPhotographer[]
  currentUserId?: string
  customerName?: string
  customerHandle?: string
  metaLine?: string
  footer?: React.ReactNode
}

export function isRequestDeadlineOverdue(
  deadlineIso: string,
  status: RequestBadgeStatus
): boolean {
  if (status !== 'pending' && status !== 'taken') return false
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
  photographers,
  currentUserId,
  customerName,
  customerHandle,
  metaLine,
  footer,
}: RequestCollapsibleDetailsProps) {
  const customerText =
    customerHandle && customerName && customerHandle !== customerName
      ? `${customerName} (${customerHandle})`
      : customerHandle || customerName

  return (
    <div className="space-y-3 border-t px-4 py-4">
      <div className="overflow-hidden">
        <Table>
          <TableBody>
            <DetailRow
              label="Schedule"
              valueClassName="whitespace-normal tabular-nums"
            >
              {formatDate(eventDate)} · {eventTime}
            </DetailRow>
            <DetailRow
              label="Location"
              valueClassName="whitespace-normal break-words"
            >
              {location}
            </DetailRow>
            <DetailRow
              label="Reward"
              valueClassName="whitespace-normal break-words"
            >
              {reward}
            </DetailRow>
            <DetailRow
              label="Album Deadline"
              valueClassName={cn(
                'whitespace-normal tabular-nums',
                isDeadlineOverdue && 'font-medium text-destructive'
              )}
            >
              {formatDate(deadline)}
              {isDeadlineOverdue && ' (Overdue)'}
            </DetailRow>
            {customerText && (
              <DetailRow
                label="Customer"
                valueClassName="whitespace-normal break-words"
              >
                {customerText}
              </DetailRow>
            )}
          </TableBody>
        </Table>
      </div>

      {photographers.length > 0 && (
        <div className="space-y-2">
          {photographers.map((photographer) => {
            const isYou =
              currentUserId !== undefined &&
              photographer.userId === currentUserId
            const showHandle =
              photographer.handle.toLowerCase() !==
              photographer.displayName.toLowerCase()

            return (
              <div
                key={photographer.userId}
                className="flex items-center gap-2.5 py-1 text-sm"
              >
                <UserAvatar
                  image={photographer.image}
                  name={photographer.displayName}
                  className="size-6 shrink-0 text-[10px]"
                />
                <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                  <span className="truncate font-medium">
                    {photographer.displayName}
                  </span>
                  {showHandle && (
                    <span className="truncate text-xs text-muted-foreground">
                      {photographer.handle}
                    </span>
                  )}
                </div>
                {isYou && (
                  <span className="shrink-0 text-xs text-muted-foreground">
                    You
                  </span>
                )}
              </div>
            )
          })}
        </div>
      )}

      {(metaLine || footer) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {metaLine && (
            <p className="text-xs text-muted-foreground">{metaLine}</p>
          )}
          {footer && (
            <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
              {footer}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
