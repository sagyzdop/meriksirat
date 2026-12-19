import * as React from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  Check,
  ChevronRight,
  Clock,
  MapPin,
  User,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { PageContainer } from '@/components/layout/page-container'
import { PageHeader } from '@/components/layout/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { DataTableFacetedFilter } from '@/components/shared/data-table-faceted-filter'
import { DateRangeFilter } from '@/components/shared/date-range-filter'
import { LoadingOverlay } from '@/components/shared/loading-overlay'
import { SearchInput } from '@/components/shared/search-input'
import { ServerDataTablePagination } from '@/components/shared/data-table/server-data-table-pagination'
import {
  isRequestDeadlineOverdue,
  RequestCollapsibleDetails,
  RequestCollapsibleRow,
} from '@/components/shared/request-collapsible'
import { ASSIGNMENT_STATUS_FILTER_OPTIONS } from '@/components/shared/request-status-badge'
import { formatDate } from '@/lib/format'
import { buildPageInfo } from '@/lib/pagination'
import {
  cancelSwapFn,
  proposeSwapFn,
  respondSwapFn,
} from '@/lib/requests/functions'
import {
  filterAndSortAssignments,
  isAssignmentFilterActive,
} from '@/lib/requests/list-filters'
import type {
  AssignmentFilters,
  AssignmentSortField,
  AssignmentSummary,
  IncomingSwapOffer,
  SwapCandidate,
} from '@/lib/requests/types'
import { cn, errorMessage } from '@/lib/utils'
import { SwapDialog } from './components/swap-dialog'

const TOOLBAR_BUTTON_CLASS = 'h-8 w-full border-dashed sm:w-auto'

interface PageProps {
  active: AssignmentSummary[]
  history: AssignmentSummary[]
  incomingSwaps: IncomingSwapOffer[]
  swapCandidates: SwapCandidate[]
  filters: AssignmentFilters
  isLoading?: boolean
  error?: unknown
}

function SortIcon({
  field,
  activeField,
  order,
}: {
  field: AssignmentSortField
  activeField: AssignmentSortField
  order: 'asc' | 'desc'
}) {
  if (activeField !== field) {
    return <ArrowUpDown className="ml-1 h-3.5 w-3.5 opacity-50" />
  }
  return order === 'asc' ? (
    <ArrowUp className="ml-1 h-3.5 w-3.5" />
  ) : (
    <ArrowDown className="ml-1 h-3.5 w-3.5" />
  )
}

export function Page({
  active,
  history,
  incomingSwaps,
  swapCandidates,
  filters,
  isLoading = false,
  error,
}: PageProps) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const [swapTargetAssignment, setSwapTargetAssignment] =
    React.useState<AssignmentSummary | null>(null)
  const [selectedCandidateId, setSelectedCandidateId] = React.useState('')

  const invalidate = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['assignments'] }),
      queryClient.invalidateQueries({ queryKey: ['requests'] }),
    ])

  const proposeMutation = useMutation({
    mutationFn: (input: { assignmentId: number; targetUserId: string }) =>
      proposeSwapFn({ data: input }),
    onSuccess: async (res) => {
      toast.success(res.message)
      setSwapTargetAssignment(null)
      setSelectedCandidateId('')
      await invalidate()
    },
    onError: (err) => {
      toast.error(errorMessage(err, 'Could not send swap request.'))
    },
  })

  const cancelSwapMutation = useMutation({
    mutationFn: (assignmentId: number) =>
      cancelSwapFn({ data: { assignmentId } }),
    onSuccess: async (res) => {
      toast.success(res.message)
      await invalidate()
    },
    onError: (err) => {
      toast.error(errorMessage(err, 'Could not cancel swap request.'))
    },
  })

  const respondSwapMutation = useMutation({
    mutationFn: (input: { assignmentId: number; accept: boolean }) =>
      respondSwapFn({ data: input }),
    onSuccess: async (res) => {
      toast.success(res.message)
      await invalidate()
    },
    onError: (err) => {
      toast.error(errorMessage(err, 'Could not respond to swap request.'))
    },
  })

  const allAssignments = React.useMemo(
    () => [...active, ...history],
    [active, history]
  )

  const filteredAssignments = React.useMemo(
    () => filterAndSortAssignments(allAssignments, filters),
    [allAssignments, filters]
  )

  const pagination = React.useMemo(
    () =>
      buildPageInfo(filteredAssignments.length, filters.page, filters.limit),
    [filteredAssignments.length, filters.page, filters.limit]
  )

  const pageItems = React.useMemo(() => {
    const start = (filters.page - 1) * filters.limit
    return filteredAssignments.slice(start, start + filters.limit)
  }, [filteredAssignments, filters.page, filters.limit])

  const updateSearch = (patch: Partial<AssignmentFilters>) =>
    navigate({
      to: '.',
      search: {
        ...filters,
        ...patch,
      },
    })

  const toggleSort = (field: AssignmentSortField) => {
    const nextOrder =
      filters.sortBy === field
        ? filters.sortOrder === 'asc'
          ? 'desc'
          : 'asc'
        : 'asc'
    updateSearch({ sortBy: field, sortOrder: nextOrder, page: 1 })
  }

  const isFiltered = isAssignmentFilterActive(filters)

  const description =
    pagination.total > 0
      ? `Showing ${pagination.total} assignment${pagination.total === 1 ? '' : 's'}`
      : 'No assignments found'

  return (
    <PageContainer>
      <PageHeader title="My Assignments" description={description} />

      {error ? (
        <Card className="mb-6 border-destructive/50">
          <CardContent className="py-4 text-sm text-destructive">
            {errorMessage(error, 'Failed to load assignments.')}
          </CardContent>
        </Card>
      ) : null}

      {incomingSwaps.length > 0 && (
        <div className="mb-6 space-y-2.5">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold">Incoming swap offers</h2>
            <Badge variant="secondary" className="h-5 px-1.5 text-xs">
              {incomingSwaps.length}
            </Badge>
          </div>
          <div className="space-y-2">
            {incomingSwaps.map((offer) => (
              <IncomingSwapRow
                key={offer.assignmentId}
                offer={offer}
                isPending={respondSwapMutation.isPending}
                onAccept={() =>
                  respondSwapMutation.mutate({
                    assignmentId: offer.assignmentId,
                    accept: true,
                  })
                }
                onDecline={() =>
                  respondSwapMutation.mutate({
                    assignmentId: offer.assignmentId,
                    accept: false,
                  })
                }
              />
            ))}
          </div>
        </div>
      )}

      <div className="space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <SearchInput
              placeholder="Search event, org, customer, #id..."
              value={filters.search}
              onChange={(value) =>
                updateSearch({ search: value || undefined, page: 1 })
              }
              className="h-8 w-full sm:w-[220px] lg:w-[260px]"
            />
            <Button
              variant="outline"
              size="sm"
              className={TOOLBAR_BUTTON_CLASS}
              onClick={() => toggleSort('eventDate')}
            >
              Event Date
              <SortIcon
                field="eventDate"
                activeField={filters.sortBy}
                order={filters.sortOrder}
              />
            </Button>
            <Button
              variant="outline"
              size="sm"
              className={TOOLBAR_BUTTON_CLASS}
              onClick={() => toggleSort('effectiveDeadline')}
            >
              Deadline
              <SortIcon
                field="effectiveDeadline"
                activeField={filters.sortBy}
                order={filters.sortOrder}
              />
            </Button>
            <DataTableFacetedFilter
              title="Status"
              options={ASSIGNMENT_STATUS_FILTER_OPTIONS}
              selectedValues={filters.status || []}
              onSelectionChange={(values) =>
                updateSearch({
                  status: values as AssignmentFilters['status'],
                  page: 1,
                })
              }
              triggerClassName="w-full sm:w-auto"
            />
            <DateRangeFilter
              from={filters.startDate}
              to={filters.endDate}
              onChange={(range) =>
                updateSearch({
                  startDate: range?.from ? range.from.toISOString() : undefined,
                  endDate: range?.to ? range.to.toISOString() : undefined,
                  page: 1,
                })
              }
              className="w-full sm:w-auto"
            />
            {isFiltered && (
              <Button
                variant="ghost"
                onClick={() =>
                  navigate({
                    to: '.',
                    search: {
                      page: 1,
                      limit: filters.limit,
                      sortBy: 'eventDate',
                      sortOrder: 'asc',
                    },
                  })
                }
                className="h-8 w-full px-2 sm:w-auto lg:px-3"
              >
                Reset
                <X className="ml-2 h-4 w-4" />
              </Button>
            )}
          </div>
        </div>

        <div className="relative space-y-3">
          {isLoading && <LoadingOverlay />}

          {!isLoading && pageItems.length === 0 ? (
            <div className="rounded-md border px-4 py-16 text-center text-sm text-muted-foreground">
              {allAssignments.length === 0 ? (
                <>
                  You have no photography assignments yet. Browse{' '}
                  <Link
                    to="/requests"
                    className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
                  >
                    All Requests
                  </Link>{' '}
                  or press{' '}
                  <span className="font-medium text-foreground">Take</span> on a
                  request card in the Telegram requests group to claim one.
                </>
              ) : (
                'No assignments match the current filters.'
              )}
            </div>
          ) : (
            pageItems.map((item) => {
              const isActive =
                item.status === 'assigned' && item.requestStatus !== 'cancelled'
              const isOverdue = isRequestDeadlineOverdue(
                item.effectiveDeadline,
                item.displayStatus
              )

              return (
                <RequestCollapsibleRow
                  key={item.id}
                  requestId={item.requestId}
                  eventName={item.eventName}
                  organization={item.organization}
                  eventDate={item.eventDate}
                  eventTime={item.eventTime}
                  status={item.displayStatus}
                  assignedCount={item.assignedPhotographers.length}
                  photographersNeeded={item.photographersNeeded}
                  isOverdue={isOverdue}
                  quickAction={
                    isActive ? (
                      item.pendingSwapTarget ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-xs"
                          disabled={cancelSwapMutation.isPending}
                          title={`Swap pending with ${item.pendingSwapTarget.displayName} (${item.pendingSwapTarget.handle})`}
                          onClick={() => cancelSwapMutation.mutate(item.id)}
                        >
                          <X className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Cancel swap</span>
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-xs"
                          title="Offer this assignment to another member"
                          onClick={() => {
                            setSwapTargetAssignment(item)
                            setSelectedCandidateId('')
                          }}
                        >
                          <ArrowLeftRight className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Swap</span>
                        </Button>
                      )
                    ) : undefined
                  }
                >
                  <RequestCollapsibleDetails
                    eventDate={item.eventDate}
                    eventTime={item.eventTime}
                    location={item.location}
                    reward={item.reward}
                    deadline={item.effectiveDeadline}
                    isDeadlineOverdue={isOverdue}
                    photographersNeeded={item.photographersNeeded}
                    assignedPhotographers={item.assignedPhotographers}
                    customerName={item.customerName}
                    customerHandle={item.customerHandle}
                    metaLine={`Assigned on ${formatDate(item.assignedAt)}`}
                    footer={
                      isActive ? (
                        item.pendingSwapTarget ? (
                          <>
                            <span className="text-xs text-muted-foreground">
                              Swap offer pending with{' '}
                              <span className="font-medium text-foreground">
                                {item.pendingSwapTarget.displayName} (
                                {item.pendingSwapTarget.handle})
                              </span>
                            </span>
                            <Button
                              size="sm"
                              variant="outline"
                              className="w-full sm:ml-auto sm:w-auto"
                              disabled={cancelSwapMutation.isPending}
                              onClick={() => cancelSwapMutation.mutate(item.id)}
                            >
                              <X className="mr-1.5 h-3.5 w-3.5" />
                              Cancel swap
                            </Button>
                          </>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            className="w-full sm:ml-auto sm:w-auto"
                            onClick={() => {
                              setSwapTargetAssignment(item)
                              setSelectedCandidateId('')
                            }}
                          >
                            <ArrowLeftRight className="mr-1.5 h-3.5 w-3.5" />
                            Swap photographer
                          </Button>
                        )
                      ) : undefined
                    }
                  />
                </RequestCollapsibleRow>
              )
            })
          )}
        </div>

        <ServerDataTablePagination
          page={pagination.page}
          totalPages={Math.max(1, pagination.totalPages)}
          limit={pagination.limit}
          totalCount={pagination.total}
          pageSizeOptions={[10, 20, 30, 50]}
          onPageChange={(page) => updateSearch({ page })}
          onPageSizeChange={(limit) => updateSearch({ limit, page: 1 })}
        />
      </div>

      <SwapDialog
        assignment={swapTargetAssignment}
        candidates={swapCandidates}
        selectedCandidateId={selectedCandidateId}
        onSelectCandidate={setSelectedCandidateId}
        onClose={() => {
          setSwapTargetAssignment(null)
          setSelectedCandidateId('')
        }}
        onConfirm={() => {
          if (!swapTargetAssignment || !selectedCandidateId) return
          proposeMutation.mutate({
            assignmentId: swapTargetAssignment.id,
            targetUserId: selectedCandidateId,
          })
        }}
        isPending={proposeMutation.isPending}
      />
    </PageContainer>
  )
}

function IncomingSwapRow({
  offer,
  isPending,
  onAccept,
  onDecline,
}: {
  offer: IncomingSwapOffer
  isPending: boolean
  onAccept: () => void
  onDecline: () => void
}) {
  return (
    <Collapsible
      className={cn(
        'rounded-md border border-primary/40 bg-card transition-shadow',
        'data-[state=open]:ring-2 data-[state=open]:ring-primary/40'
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
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                #{offer.requestId}
              </span>
              <span className="truncate font-medium">{offer.eventName}</span>
            </div>
            <div className="truncate text-xs text-muted-foreground">
              Offered by {offer.requesterName} ({offer.requesterHandle}) ·{' '}
              {offer.organization}
            </div>
          </div>

          <div className="ml-auto hidden shrink-0 items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-xs tabular-nums sm:flex">
            <Calendar className="h-3 w-3 shrink-0 text-muted-foreground" />
            <span className="text-muted-foreground">
              {formatDate(offer.eventDate)}
            </span>
            <span className="font-medium">{offer.eventTime}</span>
          </div>

          <div
            className="flex shrink-0 items-center gap-1.5"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            <Button
              size="sm"
              className="h-7 px-2.5 text-xs"
              disabled={isPending}
              onClick={onAccept}
            >
              <Check className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Accept</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2.5 text-xs"
              disabled={isPending}
              onClick={onDecline}
            >
              <X className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Decline</span>
            </Button>
          </div>

          <ChevronRight className="w-4 shrink-0 transition-transform group-data-[state=open]:rotate-90" />
        </div>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="space-y-3 border-t px-4 py-3.5 text-sm">
          <div className="grid gap-2.5 rounded-md border bg-card px-3 py-2.5 sm:grid-cols-2">
            <div className="flex items-start gap-2">
              <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <div>
                <span className="text-xs text-muted-foreground">
                  Event date
                </span>
                <div className="font-medium tabular-nums">
                  {formatDate(offer.eventDate)} · {offer.eventTime}
                </div>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <div>
                <span className="text-xs text-muted-foreground">
                  Album deadline
                </span>
                <div className="font-medium tabular-nums">
                  {formatDate(offer.effectiveDeadline)}
                </div>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <div>
                <span className="text-xs text-muted-foreground">Location</span>
                <div>{offer.location}</div>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <User className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <div>
                <span className="text-xs text-muted-foreground">
                  Offered by
                </span>
                <div>
                  {offer.requesterName} ({offer.requesterHandle})
                </div>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={isPending}
              onClick={onDecline}
            >
              Decline
            </Button>
            <Button size="sm" disabled={isPending} onClick={onAccept}>
              Accept swap
            </Button>
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
