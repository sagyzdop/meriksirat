import * as React from 'react'
import { isPast } from 'date-fns'
import { Calendar, ChevronRight, Plus } from 'lucide-react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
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
import type { RequestPhotographerInfo } from '@/lib/requests/types'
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
  photographerCount: number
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
  photographerCount,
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
            <div className="truncate font-medium">{eventName}</div>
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
              'ml-auto hidden shrink-0 items-center gap-1.5 rounded-sm bg-muted px-2 py-1 text-xs tabular-nums sm:flex',
              isOverdue && 'bg-destructive-subtle'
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

          <RequestStatusBadge
            status={status}
            photographerCount={photographerCount}
            photographersNeeded={photographersNeeded}
            mobileDot
          />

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
  status: RequestBadgeStatus
  photographersNeeded: number
  photographers: RequestPhotographerInfo[]
  currentUserId?: string
  customerName?: string
  customerHandle?: string
  rejectionReason?: string | null
  metaLine?: string
  footer?: React.ReactNode
}

export function isRequestDeadlineOverdue(
  deadlineIso: string,
  status: RequestBadgeStatus
): boolean {
  if (
    status === 'completed' ||
    status === 'rejected' ||
    status === 'cancelled' ||
    status === 'replaced'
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
  status,
  photographersNeeded,
  photographers,
  currentUserId,
  customerName,
  customerHandle,
  rejectionReason,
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
      <div className="overflow-hidden rounded-md border bg-popover">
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
            {rejectionReason && (
              <DetailRow
                label="Rejection Reason"
                valueClassName="whitespace-normal break-words text-destructive"
              >
                {rejectionReason}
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
                className="flex items-center gap-2.5 rounded-md border bg-popover px-3 py-2 text-sm"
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
                <Badge
                  variant={isYou ? 'secondary' : 'outline'}
                  className="shrink-0 text-xs"
                >
                  {isYou ? 'You' : 'Photographer'}
                </Badge>
              </div>
            )
          })}

          {showOpenSlots && (
            <div className="flex items-center gap-2 rounded-md border border-dashed bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
              <Plus className="size-3.5 shrink-0" aria-hidden="true" />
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
