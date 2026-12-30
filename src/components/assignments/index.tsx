import * as React from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, X } from 'lucide-react'
import { toast } from 'sonner'
import { PageContainer } from '@/components/layout/page-container'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Table, TableBody } from '@/components/ui/table'
import { DataTableFacetedFilter } from '@/components/shared/data-table-faceted-filter'
import { DateRangeFilter } from '@/components/shared/date-range-filter'
import { DetailRow } from '@/components/shared/detail-row'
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
import { errorMessage } from '@/lib/utils'
import { SwapDialog } from './components/swap-dialog'

const TOOLBAR_BUTTON_CLASS = 'h-8 border-dashed'

interface PageProps {
  active: AssignmentSummary[]
  history: AssignmentSummary[]
  incomingSwaps: IncomingSwapOffer[]
  swapCandidates: SwapCandidate[]
  filters: AssignmentFilters
  currentUserId: string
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
  currentUserId,
  isLoading = false,
  error,
}: PageProps) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const swapTrigger = React.useRef<HTMLButtonElement>(null)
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

  return (
    <PageContainer>
      <PageHeader title="My Requests" />

      {error ? (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {errorMessage(error, 'Failed to load requests.')}
        </p>
      ) : null}

      {incomingSwaps.length > 0 && (
        <div className="mb-6 space-y-2.5">
          <h2 className="text-sm font-semibold">Incoming swap offers</h2>
          <div className="overflow-hidden rounded-md border">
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
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            placeholder="Search requests…"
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
              className="h-8 px-2 lg:px-3"
            >
              Reset
              <X className="ml-2 h-4 w-4" />
            </Button>
          )}
        </div>

        <div className="relative overflow-hidden rounded-md border">
          {isLoading && <LoadingOverlay />}

          {!isLoading && !error && pageItems.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">
              {allAssignments.length === 0 ? (
                <>
                  No requests yet. Browse{' '}
                  <Link
                    to="/requests"
                    className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
                  >
                    All Requests
                  </Link>
                  .
                </>
              ) : (
                'No requests match the current filters.'
              )}
            </div>
          ) : (
            pageItems.map((item) => {
              const isActive =
                item.status === 'assigned' &&
                (item.requestStatus === 'pending' ||
                  item.requestStatus === 'taken')
              const isOverdue = isRequestDeadlineOverdue(
                item.effectiveDeadline,
                item.displayStatus
              )

              return (
                <RequestCollapsibleRow
                  key={item.id}
                  eventName={item.eventName}
                  organization={item.organization}
                  note={
                    item.pendingSwapTarget
                      ? `Swap pending with ${item.pendingSwapTarget.displayName}`
                      : undefined
                  }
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
                          aria-label="Cancel swap"
                          title={`Swap pending with ${item.pendingSwapTarget.displayName} (${item.pendingSwapTarget.handle})`}
                          onClick={() => cancelSwapMutation.mutate(item.id)}
                        >
                          Cancel swap
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-xs"
                          aria-label="Swap photographer"
                          onClick={(event) => {
                            swapTrigger.current = event.currentTarget
                            setSwapTargetAssignment(item)
                            setSelectedCandidateId('')
                          }}
                        >
                          Swap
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
                    photographers={item.photographers}
                    currentUserId={currentUserId}
                    customerName={item.customerName}
                    customerHandle={item.customerHandle}
                    metaLine={`Taken on ${formatDate(item.assignedAt)}`}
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
        onCloseAutoFocus={(event) => {
          if (swapTrigger.current?.isConnected) {
            event.preventDefault()
            swapTrigger.current.focus()
          }
        }}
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
    <Collapsible className="border-b last:border-b-0">
      <div className="sm:flex sm:items-center sm:gap-2 sm:pr-3">
        <CollapsibleTrigger className="group flex w-full min-w-0 flex-1 items-center gap-2 px-3 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:gap-3">
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <span className="block font-medium">{offer.eventName}</span>
            <span className="block text-xs text-muted-foreground">
              {offer.organization}
              <span className="sm:hidden">
                {' '}
                · {formatDate(offer.eventDate)}
              </span>
            </span>
            <span className="block text-xs text-muted-foreground">
              Offered by {offer.requesterName}
            </span>
          </span>
          <span className="ml-auto hidden shrink-0 items-center gap-1.5 text-xs tabular-nums sm:flex">
            <span className="text-muted-foreground">
              {formatDate(offer.eventDate)}
            </span>
            <span className="font-medium">{offer.eventTime}</span>
          </span>
          <ChevronRight
            aria-hidden="true"
            className="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-90"
          />
        </CollapsibleTrigger>
        <div className="flex shrink-0 items-center justify-end gap-1.5 px-3 pb-3 sm:p-0">
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2.5 text-xs"
            disabled={isPending}
            aria-label="Decline swap"
            onClick={onDecline}
          >
            Decline
          </Button>
          <Button
            size="sm"
            className="h-7 px-2.5 text-xs"
            disabled={isPending}
            aria-label="Accept swap"
            onClick={onAccept}
          >
            Accept
          </Button>
        </div>
      </div>
      <CollapsibleContent>
        <div className="space-y-3 border-t px-4 py-3.5 text-sm">
          <div className="overflow-hidden">
            <Table>
              <TableBody>
                <DetailRow
                  label="Schedule"
                  valueClassName="whitespace-normal tabular-nums"
                >
                  {formatDate(offer.eventDate)} · {offer.eventTime}
                </DetailRow>
                <DetailRow
                  label="Location"
                  valueClassName="whitespace-normal break-words"
                >
                  {offer.location}
                </DetailRow>
                <DetailRow
                  label="Album Deadline"
                  valueClassName="whitespace-normal tabular-nums"
                >
                  {formatDate(offer.effectiveDeadline)}
                </DetailRow>
                <DetailRow
                  label="Offered by"
                  valueClassName="whitespace-normal break-words"
                >
                  {offer.requesterName} ({offer.requesterHandle})
                </DetailRow>
              </TableBody>
            </Table>
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
