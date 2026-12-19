import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { format, isPast } from 'date-fns'
import type { DateRange } from 'react-day-picker'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronRight,
  Clock,
  X,
} from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { DataTableFacetedFilter } from '@/components/shared/data-table-faceted-filter'
import { DateRangeFilter } from '@/components/shared/date-range-filter'
import { LoadingOverlay } from '@/components/shared/loading-overlay'
import {
  getBookingStatusConfig,
  getDisplayBookingStatus,
  isBookingOverdue,
} from '@/components/shared/booking-status-badge'
import { BulkCancelBookingsDialog } from '@/components/shared/bulk-cancel-bookings-dialog'
import { ServerDataTablePagination } from '@/components/shared/data-table/server-data-table-pagination'
import { DEFAULT_BOOKING_STATUS_FILTER } from '@/lib/booking/types'
import { cn } from '@/lib/utils'
import type {
  BookingCollapsibleFilters,
  BookingCollapsiblePagination,
  BookingCollapsiblePersonInfo,
  BookingCollapsibleRowData,
  BookingStatusOption,
} from './types'
import { formatDate } from '@/lib/format'

const SELECT_W = 'w-4'
const CHEVRON_W = 'w-4'

const TOOLBAR_BUTTON_CLASS = 'h-8 w-full border-dashed sm:w-auto'

function getInitials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

function resolveImageSrc(image?: string | null): string | undefined {
  if (!image) return undefined
  // User avatars are absolute URLs (e.g. Google OAuth) while R2-backed images
  // are bare keys served through /api/images/{key}.
  if (image.startsWith('http') || image.startsWith('/')) return image
  return `/api/images/${image}`
}

interface PersonLinkProps {
  person: BookingCollapsiblePersonInfo
}

function PersonLink({ person }: PersonLinkProps) {
  const router = useRouter()

  if (person.href) {
    return (
      <a
        href={person.href}
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          router.navigate({ href: person.href! })
        }}
        className="inline-block max-w-full truncate align-middle hover:underline"
      >
        {person.name}
      </a>
    )
  }

  return <span className="block truncate">{person.name}</span>
}

interface BookingCollapsibleRowProps<T extends BookingCollapsibleRowData> {
  booking: T
  name: string
  person?: BookingCollapsiblePersonInfo
  selected: boolean
  onSelectedChange: (selected: boolean) => void
  renderCollapsibleContent: (booking: T) => React.ReactNode
}

function BookingCollapsibleRow<T extends BookingCollapsibleRowData>({
  booking,
  name,
  person,
  selected,
  onSelectedChange,
  renderCollapsibleContent,
}: BookingCollapsibleRowProps<T>) {
  const isOverdue = isBookingOverdue(booking.endTime, booking.status)
  const statusConfig = getBookingStatusConfig(
    getDisplayBookingStatus(booking.endTime, booking.status)
  )
  const eventName = booking.userEventDetails?.trim()

  const itemCount = booking.items.length
  const itemLabel = itemCount === 1 ? 'item' : 'items'

  return (
    <Collapsible
      className={cn(
        'rounded-md border bg-card transition-shadow',
        'data-[state=open]:ring-2 data-[state=open]:ring-primary/40'
      )}
    >
      <CollapsibleTrigger asChild>
        <div
          role="button"
          tabIndex={0}
          className="group flex cursor-pointer items-center gap-2 px-4 py-3 transition-colors hover:bg-muted/50 sm:gap-3"
        >
          <div
            className={cn(SELECT_W, 'flex items-center')}
            onClick={(event) => event.stopPropagation()}
          >
            <Checkbox
              checked={selected}
              onCheckedChange={(value) => onSelectedChange(!!value)}
              aria-label={`Select booking ${booking.id}`}
            />
          </div>

          <div className="flex min-w-0 flex-1 items-center gap-2">
            {person && (
              <Avatar className="h-6 w-6 shrink-0">
                <AvatarImage
                  src={resolveImageSrc(person.image)}
                  alt={person.name}
                />
                <AvatarFallback className="text-[10px]">
                  {getInitials(person.name)}
                </AvatarFallback>
              </Avatar>
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">
                {person ? <PersonLink person={person} /> : name}
              </div>
              {eventName && (
                <div className="truncate text-xs text-muted-foreground">
                  {eventName}
                </div>
              )}
            </div>
          </div>

          <div
            className={cn(
              'ml-auto flex min-w-0 items-center gap-1 rounded-sm bg-muted px-2 py-1 text-xs tabular-nums',
              isOverdue && 'bg-destructive-subtle'
            )}
          >
            <Clock className="h-3 w-3 shrink-0 text-muted-foreground" />
            <div className="flex min-w-0 flex-col sm:flex-row sm:items-center sm:gap-1.5">
              <span className="truncate text-muted-foreground">
                {formatDate(booking.startTime)}
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <span
                  className={cn('font-medium', isOverdue && 'text-destructive')}
                >
                  {format(new Date(booking.startTime), 'HH:mm')}
                </span>
                <ArrowRight
                  className="h-3 w-3 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span
                  className={cn('font-medium', isOverdue && 'text-destructive')}
                >
                  {format(new Date(booking.endTime), 'HH:mm')}
                </span>
              </span>
            </div>
          </div>

          <Badge
            variant="outline"
            className={cn(
              'h-6 min-w-6 shrink-0 justify-center gap-1.5 rounded-full px-2.5 text-xs font-medium tabular-nums',
              statusConfig.color
            )}
            title={`${itemCount} ${itemLabel} ${statusConfig.label}`}
          >
            <span
              className={cn('size-1.5 shrink-0 rounded-full', statusConfig.dot)}
              aria-hidden="true"
            />
            <span>{itemCount}</span>
            <span className="hidden sm:inline">
              {itemLabel} {statusConfig.label.toLowerCase()}
            </span>
          </Badge>

          <ChevronRight
            className={cn(
              CHEVRON_W,
              'shrink-0 transition-transform group-data-[state=open]:rotate-90'
            )}
          />
        </div>
      </CollapsibleTrigger>
      <CollapsibleContent>
        {renderCollapsibleContent(booking)}
      </CollapsibleContent>
    </Collapsible>
  )
}

interface BookingCollapsibleListProps<T extends BookingCollapsibleRowData> {
  bookings: T[]
  pagination: BookingCollapsiblePagination
  filters: BookingCollapsibleFilters
  statusOptions: BookingStatusOption[]
  isLoading?: boolean
  showOverdueBanner?: boolean
  calendarActionText: string
  isCancellable: (status: string) => boolean
  bulkCancelFn: (bookingId: number) => Promise<unknown>
  queryKey?: string[]
  getDisplayName: (booking: T) => string
  getPersonInfo?: (booking: T) => BookingCollapsiblePersonInfo
  renderCollapsibleContent: (booking: T) => React.ReactNode
  onSortChange: (sortBy: string, sortOrder: 'asc' | 'desc') => void
  onStatusFilterChange: (values: string[] | undefined) => void
  onDateFilterChange: (range: DateRange | undefined) => void
  onResetFilters: () => void
  onPageChange: (page: number) => void
  onPageSizeChange: (limit: number) => void
}

export function BookingCollapsibleList<T extends BookingCollapsibleRowData>({
  bookings,
  pagination,
  filters,
  statusOptions,
  isLoading = false,
  showOverdueBanner = false,
  calendarActionText,
  isCancellable,
  bulkCancelFn,
  queryKey = ['bookings'],
  getDisplayName,
  getPersonInfo,
  renderCollapsibleContent,
  onSortChange,
  onStatusFilterChange,
  onDateFilterChange,
  onResetFilters,
  onPageChange,
  onPageSizeChange,
}: BookingCollapsibleListProps<T>) {
  const queryClient = useQueryClient()
  const [selectedIds, setSelectedIds] = React.useState<Set<number>>(
    () => new Set()
  )
  const [bulkCancelOpen, setBulkCancelOpen] = React.useState(false)
  const [isBulkCancelling, setIsBulkCancelling] = React.useState(false)

  const overdueCount = React.useMemo(() => {
    if (!showOverdueBanner) return 0
    return bookings.filter(
      (booking) =>
        isPast(new Date(booking.endTime)) &&
        (booking.status === 'active' || booking.status === 'partially_returned')
    ).length
  }, [bookings, showOverdueBanner])

  const isFiltered = React.useMemo(() => {
    const statuses = filters.status ?? []
    const statusDiffers =
      statuses.length !== DEFAULT_BOOKING_STATUS_FILTER.length ||
      statuses.some(
        (status) =>
          !(DEFAULT_BOOKING_STATUS_FILTER as readonly string[]).includes(status)
      )
    return statusDiffers || !!(filters.startDate || filters.endDate)
  }, [filters])

  const allPageSelected =
    bookings.length > 0 &&
    bookings.every((booking) => selectedIds.has(booking.id))

  const toggleAllRows = (selected: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      bookings.forEach((booking) => {
        if (selected) next.add(booking.id)
        else next.delete(booking.id)
      })
      return next
    })
  }

  const toggleRow = (bookingId: number, selected: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (selected) next.add(bookingId)
      else next.delete(bookingId)
      return next
    })
  }

  const cancellableBookingIds = bookings
    .filter(
      (booking) => selectedIds.has(booking.id) && isCancellable(booking.status)
    )
    .map((booking) => booking.id)

  const handleBulkCancel = async () => {
    if (cancellableBookingIds.length === 0) return

    setIsBulkCancelling(true)
    const results = await Promise.allSettled(
      cancellableBookingIds.map(bulkCancelFn)
    )

    const successCount = results.filter(
      (result) => result.status === 'fulfilled'
    ).length
    const failedCount = results.length - successCount

    if (successCount > 0) {
      toast.success(
        `Cancelled ${successCount} booking${successCount === 1 ? '' : 's'}`
      )
      setSelectedIds(new Set())
      await queryClient.invalidateQueries({ queryKey })
    }

    if (failedCount > 0) {
      toast.error('Some bookings could not be cancelled', {
        description: `Failed to cancel ${failedCount} booking${failedCount === 1 ? '' : 's'}.`,
      })
    }

    setIsBulkCancelling(false)
    setBulkCancelOpen(false)
  }

  return (
    <div className="space-y-4">
      {overdueCount > 0 && (
        <div className="rounded-lg border border-destructive bg-destructive-subtle p-4">
          <div className="flex items-center gap-2">
            <div className="flex h-5 w-5 items-center justify-center rounded-full bg-destructive">
              <span className="text-[10px] font-bold text-white">!</span>
            </div>
            <p className="text-sm font-medium text-destructive">
              {overdueCount} overdue booking{overdueCount === 1 ? '' : 's'}{' '}
              detected on this page
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <Button
            variant="outline"
            size="sm"
            className={TOOLBAR_BUTTON_CLASS}
            onClick={() => toggleAllRows(!allPageSelected)}
            aria-label={
              allPageSelected
                ? 'Deselect all bookings on this page'
                : 'Select all bookings on this page'
            }
          >
            <Check
              className={cn('h-4 w-4', !allPageSelected && 'opacity-40')}
            />
            {allPageSelected ? 'Deselect all' : 'Select all'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className={TOOLBAR_BUTTON_CLASS}
            onClick={() =>
              onSortChange(
                'startTime',
                filters.sortOrder === 'asc' ? 'desc' : 'asc'
              )
            }
          >
            Booking Time
            {filters.sortBy === 'startTime' ? (
              filters.sortOrder === 'asc' ? (
                <ArrowUp className="ml-1 h-3.5 w-3.5" />
              ) : (
                <ArrowDown className="ml-1 h-3.5 w-3.5" />
              )
            ) : (
              <ArrowUpDown className="ml-1 h-3.5 w-3.5 opacity-50" />
            )}
          </Button>
          <DataTableFacetedFilter
            title="Status"
            options={statusOptions}
            selectedValues={filters.status || []}
            onSelectionChange={(values) => onStatusFilterChange(values)}
            triggerClassName="w-full sm:w-auto"
          />
          <DateRangeFilter
            from={filters.startDate}
            to={filters.endDate}
            onChange={onDateFilterChange}
            className="w-full sm:w-auto"
          />
          {isFiltered && (
            <Button
              variant="ghost"
              onClick={onResetFilters}
              className="h-8 w-full px-2 sm:w-auto lg:px-3"
            >
              Reset
              <X className="ml-2 h-4 w-4" />
            </Button>
          )}
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
          <Button
            variant="destructive"
            size="sm"
            className="h-8 w-full sm:w-auto"
            disabled={cancellableBookingIds.length === 0}
            onClick={() => setBulkCancelOpen(true)}
          >
            Cancel Selected
          </Button>
        </div>
      </div>

      <div className="relative space-y-3">
        {isLoading && <LoadingOverlay />}

        {!isLoading && bookings.length === 0 ? (
          <div className="rounded-md border py-16 text-center text-sm text-muted-foreground">
            No bookings found.
          </div>
        ) : (
          bookings.map((booking) => (
            <BookingCollapsibleRow
              key={booking.id}
              booking={booking}
              name={getDisplayName(booking)}
              person={getPersonInfo?.(booking)}
              selected={selectedIds.has(booking.id)}
              onSelectedChange={(selected) => toggleRow(booking.id, selected)}
              renderCollapsibleContent={renderCollapsibleContent}
            />
          ))
        )}
      </div>

      <BulkCancelBookingsDialog
        open={bulkCancelOpen}
        onOpenChange={setBulkCancelOpen}
        cancellableCount={cancellableBookingIds.length}
        totalSelectedCount={selectedIds.size}
        isProcessing={isBulkCancelling}
        onConfirm={handleBulkCancel}
        calendarActionText={calendarActionText}
      />

      <ServerDataTablePagination
        page={pagination.page}
        totalPages={pagination.totalPages}
        limit={pagination.limit}
        selectedCount={selectedIds.size}
        totalCount={pagination.total}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
      />
    </div>
  )
}
