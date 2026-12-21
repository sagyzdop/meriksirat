import * as React from 'react'
import { isPast } from 'date-fns'
import { ChevronRight } from 'lucide-react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Table, TableBody } from '@/components/ui/table'
import { DetailRow } from '@/components/shared/detail-row'
import {
  RequestStatusBadge,
  type RequestBadgeStatus,
} from '@/components/shared/request-status-badge'
import { formatDate } from '@/lib/format'
import type { RequestAssignedPhotographer } from '@/lib/requests/types'
import { cn } from '@/lib/utils'

function getInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

function resolveAvatarSrc(image?: string | null): string | undefined {
  if (!image) return undefined
  if (image.startsWith('http') || image.startsWith('/')) return image
  return `/api/images/${image}`
}

interface RequestCollapsibleRowProps {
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
    <Collapsible className={cn('border-b last:border-b-0', className)}>
      <div className="flex items-center gap-2 pr-3">
        <CollapsibleTrigger className="group flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-3 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring sm:gap-3">
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium group-data-[state=open]:whitespace-normal group-data-[state=open]:break-words">
              {eventName}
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
              'ml-auto hidden shrink-0 items-center gap-1.5 text-xs tabular-nums sm:flex'
            )}
          >
            <span className="text-muted-foreground">
              {formatDate(eventDate)}
            </span>
            <span
              className={cn('font-medium', isOverdue && 'text-destructive')}
            >
              {eventTime}
            </span>
          </div>

          <RequestStatusBadge
            status={status}
            assignedCount={assignedCount}
            photographersNeeded={photographersNeeded}
            mobileDot
          />

          <ChevronRight className="w-4 shrink-0 transition-transform group-data-[state=open]:rotate-90" />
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
  status: RequestBadgeStatus
  photographersNeeded: number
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
  status,
  photographersNeeded,
  photographers,
  currentUserId,
  customerName,
  customerHandle,
  metaLine,
  footer,
}: RequestCollapsibleDetailsProps) {
  const showOpenSlots =
    status === 'pending' && photographers.length < photographersNeeded
  const openSlots = Math.max(0, photographersNeeded - photographers.length)

  const customerText =
    customerHandle && customerName && customerHandle !== customerName
      ? `${customerName} (${customerHandle})`
      : customerHandle || customerName

  return (
    <div className="space-y-3 border-t px-4 py-4">
      <div className="overflow-hidden">
        <Table>
          <TableBody>
            <DetailRow label="Schedule" valueClassName="tabular-nums">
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
                'tabular-nums',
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

      {(photographers.length > 0 || showOpenSlots) && (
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
                <Avatar className="size-6 shrink-0">
                  <AvatarImage
                    src={resolveAvatarSrc(photographer.image)}
                    alt={photographer.displayName}
                  />
                  <AvatarFallback
                    className={cn(
                      'text-[10px]',
                      isYou && 'bg-primary text-primary-foreground'
                    )}
                  >
                    {getInitials(photographer.displayName)}
                  </AvatarFallback>
                </Avatar>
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

          {showOpenSlots && (
            <div className="py-1 text-sm text-muted-foreground">
              <span>
                {openSlots === 1
                  ? '1 open photographer slot'
                  : `${openSlots} open photographer slots`}
              </span>
            </div>
          )}
        </div>
      )}

      {(metaLine || footer) && (
        <div className="flex flex-col gap-2 pt-0.5 sm:flex-row sm:items-center sm:justify-between">
          {metaLine && (
            <p className="text-xs text-muted-foreground">{metaLine}</p>
          )}
          {footer && (
            <div className="flex flex-col gap-2 sm:ml-auto sm:flex-row sm:items-center">
              {footer}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
