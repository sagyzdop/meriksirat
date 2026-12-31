import * as React from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  ClipboardList,
  RotateCcw,
  X,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { PageContainer } from '@/components/layout/page-container'
import { PageHeader } from '@/components/layout/page-header'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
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
import { REQUEST_STATUS_FILTER_OPTIONS } from '@/components/shared/request-status-badge'
import { formatDate } from '@/lib/format'
import type { PageInfo } from '@/lib/pagination'
import {
  completeRequestFn,
  rejectRequestFn,
  reopenRequestFn,
  takeRequestFn,
} from '@/lib/requests/functions'
import { isRequestFilterActive } from '@/lib/requests/list-filters'
import type {
  RequestFilters,
  RequestSortField,
  RequestSummary,
} from '@/lib/requests/types'
import { errorMessage } from '@/lib/utils'

const TOOLBAR_BUTTON_CLASS = 'h-8 w-full border-dashed sm:w-auto'

interface PageProps {
  requests: RequestSummary[]
  pagination: PageInfo
  filters: RequestFilters
  canTakeRequests: boolean
  canManageRequests: boolean
  currentUserId: string
  isLoading?: boolean
  error?: unknown
}

function SortIcon({
  field,
  activeField,
  order,
}: {
  field: RequestSortField
  activeField: RequestSortField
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

function buildMetaLine(item: RequestSummary): string {
  const parts = [`Submitted on ${formatDate(item.createdAt)}`]
  if (item.completedAt) {
    parts.push(
      `Completed on ${formatDate(item.completedAt)}${item.completedByName ? ` by ${item.completedByName}` : ''}`
    )
    if (item.countsTowardSemesterTotal && !item.hasApprovedAlbum) {
      parts.push('Counts toward semester total (off-platform)')
    }
  } else if (item.rejectedAt) {
    parts.push(
      `Rejected on ${formatDate(item.rejectedAt)}${item.rejectedByName ? ` by ${item.rejectedByName}` : ''}`
    )
  } else if (item.cancelledAt) {
    parts.push(`Cancelled on ${formatDate(item.cancelledAt)}`)
  }
  if (item.myPendingSwapTarget) {
    parts.push(
      `Swap pending with ${item.myPendingSwapTarget.displayName} (${item.myPendingSwapTarget.handle})`
    )
  }
  return parts.join(' · ')
}

export function Page({
  requests,
  pagination,
  filters,
  canTakeRequests,
  canManageRequests,
  currentUserId,
  isLoading = false,
  error,
}: PageProps) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [takeTarget, setTakeTarget] = React.useState<RequestSummary | null>(
    null
  )
  const [manageTarget, setManageTarget] = React.useState<{
    request: RequestSummary
    action: 'complete' | 'reject' | 'reopen'
  } | null>(null)
  const [rejectionReason, setRejectionReason] = React.useState('')
  const [completeCountsTowardSemester, setCompleteCountsTowardSemester] =
    React.useState(false)

  const invalidateRequests = () =>
    queryClient.invalidateQueries({ queryKey: ['requests'] })

  const takeMutation = useMutation({
    mutationFn: (requestId: number) => takeRequestFn({ data: { requestId } }),
    onSuccess: async (res) => {
      toast.success(res.message)
      setTakeTarget(null)
      await invalidateRequests()
    },
    onError: (err) => {
      toast.error(errorMessage(err, 'Could not take request.'))
    },
  })

  const manageMutation = useMutation({
    mutationFn: async (input: {
      requestId: number
      action: 'complete' | 'reject' | 'reopen'
      reason?: string
      countsTowardSemesterTotal?: boolean
    }) => {
      if (input.action === 'complete') {
        return await completeRequestFn({
          data: {
            requestId: input.requestId,
            countsTowardSemesterTotal: input.countsTowardSemesterTotal ?? false,
          },
        })
      }
      if (input.action === 'reject') {
        return await rejectRequestFn({
          data: { requestId: input.requestId, reason: input.reason ?? '' },
        })
      }
      return await reopenRequestFn({
        data: { requestId: input.requestId },
      })
    },
    onSuccess: async (res) => {
      toast.success(res.message)
      setManageTarget(null)
      setRejectionReason('')
      setCompleteCountsTowardSemester(false)
      await invalidateRequests()
    },
    onError: (err) => {
      toast.error(errorMessage(err, 'Could not update request.'))
    },
  })

  const updateSearch = (patch: Partial<RequestFilters>) =>
    navigate({
      to: '.',
      search: {
        ...filters,
        ...patch,
      },
    })

  const toggleSort = (field: RequestSortField) => {
    const nextOrder =
      filters.sortBy === field
        ? filters.sortOrder === 'asc'
          ? 'desc'
          : 'asc'
        : 'asc'
    updateSearch({ sortBy: field, sortOrder: nextOrder, page: 1 })
  }

  const isFiltered = isRequestFilterActive(filters)

  const description =
    pagination.total > 0
      ? `Showing ${pagination.total} photography request${pagination.total === 1 ? '' : 's'}`
      : 'No photography requests found'

  return (
    <PageContainer>
      <PageHeader title="All Requests" description={description} />

      {error ? (
        <Card className="mb-6 border-destructive/50">
          <CardContent className="py-4 text-sm text-destructive">
            {errorMessage(error, 'Failed to load requests.')}
          </CardContent>
        </Card>
      ) : null}

      <div className="space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <SearchInput
              placeholder="Search requests, org..."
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
              onClick={() => toggleSort('defaultDeadline')}
            >
              Deadline
              <SortIcon
                field="defaultDeadline"
                activeField={filters.sortBy}
                order={filters.sortOrder}
              />
            </Button>
            <DataTableFacetedFilter
              title="Status"
              options={REQUEST_STATUS_FILTER_OPTIONS}
              selectedValues={filters.status || []}
              onSelectionChange={(values) =>
                updateSearch({
                  status: values as RequestFilters['status'],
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

          {!isLoading && requests.length === 0 ? (
            <div className="rounded-md border py-16 text-center text-sm text-muted-foreground">
              No photography requests match the current filters.
            </div>
          ) : (
            requests.map((item) => {
              const isOpen =
                item.status === 'pending' || item.status === 'taken'
              const hasOpenSlot = item.status === 'pending'
              const isMine = item.mySlotId !== null
              const canTake = hasOpenSlot && !isMine && canTakeRequests
              const canReopen =
                canManageRequests &&
                (item.status === 'completed' || item.status === 'rejected')
              const isOverdue = isRequestDeadlineOverdue(
                item.defaultDeadline,
                item.status
              )

              return (
                <RequestCollapsibleRow
                  key={item.id}
                  eventName={item.eventName}
                  organization={item.organization}
                  eventDate={item.eventDate}
                  eventTime={item.eventTime}
                  status={item.status}
                  photographerCount={item.photographers.length}
                  photographersNeeded={item.photographersNeeded}
                  isOverdue={isOverdue}
                  quickAction={
                    canTake ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2.5 text-xs"
                        disabled={takeMutation.isPending}
                        onClick={() => setTakeTarget(item)}
                      >
                        Take
                      </Button>
                    ) : isMine ? (
                      <Badge variant="secondary" className="h-6 text-xs">
                        Yours
                      </Badge>
                    ) : undefined
                  }
                >
                  <RequestCollapsibleDetails
                    eventDate={item.eventDate}
                    eventTime={item.eventTime}
                    location={item.location}
                    reward={item.reward}
                    deadline={item.defaultDeadline}
                    isDeadlineOverdue={isOverdue}
                    status={item.status}
                    photographersNeeded={item.photographersNeeded}
                    photographers={item.photographers}
                    currentUserId={currentUserId}
                    customerName={item.customerName}
                    customerHandle={item.customerHandle}
                    rejectionReason={item.rejectionReason}
                    metaLine={buildMetaLine(item)}
                    footer={
                      <>
                        {isMine && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="w-full sm:w-auto"
                            asChild
                          >
                            <Link to="/my-requests">
                              <ClipboardList className="mr-1.5 h-3.5 w-3.5" />
                              Manage in My Requests
                            </Link>
                          </Button>
                        )}
                        {canTake && (
                          <Button
                            size="sm"
                            className="w-full sm:w-auto"
                            disabled={takeMutation.isPending}
                            onClick={() => setTakeTarget(item)}
                          >
                            Take request
                          </Button>
                        )}
                        {canManageRequests && isOpen && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              className="w-full sm:w-auto"
                              disabled={manageMutation.isPending}
                              onClick={() => {
                                setRejectionReason('')
                                setManageTarget({
                                  request: item,
                                  action: 'reject',
                                })
                              }}
                            >
                              <XCircle className="mr-1.5 h-3.5 w-3.5" />
                              Reject
                            </Button>
                            <Button
                              size="sm"
                              className="w-full sm:w-auto"
                              disabled={manageMutation.isPending}
                              onClick={() => {
                                setCompleteCountsTowardSemester(false)
                                setManageTarget({
                                  request: item,
                                  action: 'complete',
                                })
                              }}
                            >
                              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                              Complete
                            </Button>
                          </>
                        )}
                        {canReopen && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="w-full sm:w-auto"
                            disabled={manageMutation.isPending}
                            onClick={() =>
                              setManageTarget({
                                request: item,
                                action: 'reopen',
                              })
                            }
                          >
                            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                            Reopen
                          </Button>
                        )}
                      </>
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

      <AlertDialog
        open={takeTarget !== null}
        onOpenChange={(open) => {
          if (!open) setTakeTarget(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Take &ldquo;{takeTarget?.eventName}&rdquo;?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {takeTarget
                ? `You will take a photographer slot for ${takeTarget.eventName} (${formatDate(takeTarget.eventDate)} · ${takeTarget.eventTime}). Default album deadline is ${formatDate(takeTarget.defaultDeadline)}.`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={takeMutation.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={takeMutation.isPending || !takeTarget}
              onClick={(event) => {
                event.preventDefault()
                if (!takeTarget) return
                takeMutation.mutate(takeTarget.id)
              }}
            >
              {takeMutation.isPending ? 'Taking...' : 'Take request'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={manageTarget !== null}
        onOpenChange={(open) => {
          if (!open && !manageMutation.isPending) {
            setManageTarget(null)
            setRejectionReason('')
            setCompleteCountsTowardSemester(false)
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {manageTarget?.action === 'complete'
                ? `Complete "${manageTarget.request.eventName}"?`
                : manageTarget?.action === 'reject'
                  ? `Reject "${manageTarget.request.eventName}"?`
                  : `Reopen "${manageTarget?.request.eventName ?? ''}"?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {manageTarget?.action === 'complete'
                ? 'The customer will be notified that this request is completed, and deadline reminders will stop.'
                : manageTarget?.action === 'reject'
                  ? 'All current photographer slots will be released, and the customer will receive the rejection reason below.'
                  : manageTarget?.request.status === 'rejected'
                    ? 'The request will return to Pending with no photographers, and the customer will be notified.'
                    : 'The request will reopen with its current photographers, and the customer will be notified.'}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {manageTarget?.action === 'complete' &&
            manageTarget.request.photographers.length > 0 &&
            !manageTarget.request.hasApprovedAlbum && (
              <div className="rounded-md border p-3">
                <label className="flex items-start gap-3 text-sm">
                  <Checkbox
                    checked={completeCountsTowardSemester}
                    onCheckedChange={(checked) =>
                      setCompleteCountsTowardSemester(!!checked)
                    }
                  />
                  <span className="space-y-0.5 leading-snug">
                    <span className="block font-medium">
                      Count toward photographers&apos; semester total
                      (off-platform delivery)
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      Enable for private shoots delivered outside Meriksirat so
                      assigned photographers still receive credit. Automatically
                      superseded if a counting album is later approved for this
                      request.
                    </span>
                  </span>
                </label>
              </div>
            )}

          {manageTarget?.action === 'reject' && (
            <div className="space-y-2 py-1">
              <Label htmlFor="request-rejection-reason">Rejection reason</Label>
              <Textarea
                id="request-rejection-reason"
                value={rejectionReason}
                onChange={(event) => setRejectionReason(event.target.value)}
                maxLength={1000}
                rows={3}
                placeholder="Explain why this request cannot be accepted..."
              />
            </div>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={manageMutation.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={
                manageMutation.isPending ||
                !manageTarget ||
                (manageTarget.action === 'reject' && !rejectionReason.trim())
              }
              onClick={(event) => {
                event.preventDefault()
                if (!manageTarget) return
                manageMutation.mutate({
                  requestId: manageTarget.request.id,
                  action: manageTarget.action,
                  reason:
                    manageTarget.action === 'reject'
                      ? rejectionReason
                      : undefined,
                  countsTowardSemesterTotal:
                    manageTarget.action === 'complete'
                      ? completeCountsTowardSemester
                      : undefined,
                })
              }}
            >
              {manageMutation.isPending
                ? 'Saving...'
                : manageTarget?.action === 'complete'
                  ? 'Complete request'
                  : manageTarget?.action === 'reject'
                    ? 'Reject request'
                    : 'Reopen request'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageContainer>
  )
}
