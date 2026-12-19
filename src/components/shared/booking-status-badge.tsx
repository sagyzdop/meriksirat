import { Badge } from '@/components/ui/badge'
import { isPast } from 'date-fns'
import { AlertCircle } from 'lucide-react'
import type { BookingStatus } from '@/lib/booking/types'
import { cn } from '@/lib/utils'

export interface BookingStatusConfigEntry {
  label: string
  variant: 'default' | 'secondary' | 'destructive' | 'outline'
  color: string
  dot: string
}

export const bookingStatusConfig: Record<
  BookingStatus,
  BookingStatusConfigEntry
> = {
  booked: {
    label: 'Booked',
    variant: 'secondary',
    color: 'bg-info-subtle text-info border-info',
    dot: 'bg-info',
  },
  active: {
    label: 'Active',
    variant: 'default',
    color: 'bg-success-subtle text-success border-success',
    dot: 'bg-success',
  },
  returned: {
    label: 'Returned',
    variant: 'secondary',
    color: 'bg-muted text-muted-foreground border-border',
    dot: 'bg-muted-foreground',
  },
  cancelled: {
    label: 'Cancelled',
    variant: 'destructive',
    color: 'bg-destructive-subtle text-destructive border-destructive',
    dot: 'bg-destructive',
  },
  overdue: {
    label: 'Overdue',
    variant: 'destructive',
    color: 'bg-destructive-subtle text-destructive border-destructive',
    dot: 'bg-destructive',
  },
  partially_returned: {
    label: 'Partially Returned',
    variant: 'default',
    color: 'bg-warning-subtle text-warning border-warning',
    dot: 'bg-warning',
  },
}

export function getBookingStatusConfig(
  status: string
): BookingStatusConfigEntry {
  return (
    bookingStatusConfig[status as BookingStatus] ?? bookingStatusConfig.booked
  )
}

export function isBookingOverdue(
  endTime: Date | string,
  status: string
): boolean {
  return (
    isPast(new Date(endTime)) &&
    (status === 'active' || status === 'partially_returned')
  )
}

export function getDisplayBookingStatus(
  endTime: Date | string,
  status: string
): BookingStatus {
  return isBookingOverdue(endTime, status)
    ? 'overdue'
    : (status as BookingStatus)
}

interface BookingStatusBadgeProps {
  status: string
  endTime?: Date | string
  showOverdueIcon?: boolean
  colorized?: boolean
  mobileDot?: boolean
  className?: string
}

export function BookingStatusBadge({
  status,
  endTime,
  showOverdueIcon = false,
  colorized = false,
  mobileDot = false,
  className,
}: BookingStatusBadgeProps) {
  const displayStatus =
    endTime != null ? getDisplayBookingStatus(endTime, status) : status
  const config = getBookingStatusConfig(displayStatus)
  const isOverdue = endTime != null && isBookingOverdue(endTime, status)

  return (
    <Badge
      variant={colorized ? 'outline' : config.variant}
      className={cn(
        colorized && config.color,
        'w-fit gap-1.5 rounded-full',
        className
      )}
      title={config.label}
    >
      <span
        className={cn(
          'size-1.5 shrink-0 rounded-full',
          config.dot,
          !colorized && !mobileDot && 'hidden',
          !colorized && mobileDot && 'sm:hidden'
        )}
        aria-hidden="true"
      />
      {isOverdue && showOverdueIcon && (
        <AlertCircle
          className={cn('h-3 w-3', mobileDot && 'hidden sm:inline')}
          aria-hidden="true"
        />
      )}
      <span className={cn(mobileDot && 'hidden sm:inline')}>
        {config.label}
      </span>
    </Badge>
  )
}
