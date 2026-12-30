import * as React from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowDown, ArrowUp, ArrowUpDown, X } from 'lucide-react'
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
import { manageRequestFn, takeRequestFn } from '@/lib/requests/functions'
import { Textarea } from '@/components/ui/textarea'
import { isRequestFilterActive } from '@/lib/requests/list-filters'
import type {
  RequestFilters,
  RequestSortField,
  RequestSummary,
} from '@/lib/requests/types'
import { errorMessage } from '@/lib/utils'

const TOOLBAR_BUTTON_CLASS = 'h-8 border-dashed'

interface PageProps {
  requests: RequestSummary[]
  pagination: PageInfo
  filters: RequestFilters
  canTakeRequests: boolean
  canManageRequests?: boolean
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

export function Page({
  requests,
  pagination,
  filters,
  canTakeRequests,
  canManageRequests = false,
  currentUserId,
  isLoading = false,
  error,
}: PageProps) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const dialogTrigger = React.useRef<HTMLButtonElement>(null)
  const restoreDialogFocus = (event: Event) => {
    if (dialogTrigger.current?.isConnected) {
      event.preventDefault()
      dialogTrigger.current.focus()
    }
  }
  const [takeTarget, setTakeTarget] = React.useState<RequestSummary | null>(
    null
  )

  const [manageTarget, setManageTarget] = React.useState<{
    request: RequestSummary
    action: 'complete' | 'reject' | 'reopen'
  } | null>(null)
  const [reason, setReason] = React.useState('')
  const manageMutation = useMutation({
    mutationFn: () => {
      if (!manageTarget) throw new Error('No request selected')
      return manageRequestFn({
        data: {
          requestId: manageTarget.request.id,
          action: manageTarget.action,
          reason,
          confirmIncompleteAlbums: manageTarget.action === 'complete',
          expectedUpdatedAt: manageTarget.request.updatedAt || '',
        },
      })
    },
    onSuccess: async (result) => {
      toast.success(result.message)
      setManageTarget(null)
      setReason('')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['requests'] }),
        queryClient.invalidateQueries({ queryKey: ['assignments'] }),
      ])
    },
    onError: (err) =>
      toast.error(errorMessage(err, 'Request could not be updated.')),
  })
  const openManage = (
    request: RequestSummary,
    action: 'complete' | 'reject' | 'reopen',
    trigger: HTMLButtonElement
  ) => {
    dialogTrigger.current = trigger
    setReason('')
    setManageTarget({ request, action })
  }
  const takeMutation = useMutation({
    mutationFn: (requestId: number) => takeRequestFn({ data: { requestId } }),
    onSuccess: async (res) => {
      toast.success(res.message)
      setTakeTarget(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['requests'] }),
        queryClient.invalidateQueries({ queryKey: ['assignments'] }),
      ])
    },
    onError: (err) => {
      toast.error(errorMessage(err, 'Could not take request.'))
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

  return (
    <PageContainer>
      <PageHeader title="All Requests" />

      {error ? (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {errorMessage(error, 'Failed to load requests.')}
        </p>
      ) : null}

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

          {!isLoading && !error && requests.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
              {isFiltered
                ? 'No requests match the current filters.'
                : 'No requests yet.'}
            </p>
          ) : (
            requests.map((item) => {
              const hasOpenSlot = item.status === 'pending'
              const isMine = item.myAssignmentId !== null
              const canTake = hasOpenSlot && !isMine && canTakeRequests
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
                  assignedCount={item.assignedPhotographers.length}
                  photographersNeeded={item.photographersNeeded}
                  isOverdue={isOverdue}
                  quickAction={
                    canTake ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2.5 text-xs"
                        disabled={takeMutation.isPending}
                        onClick={(event) => {
                          dialogTrigger.current = event.currentTarget
                          setTakeTarget(item)
                        }}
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
                    photographers={item.assignedPhotographers}
                    currentUserId={currentUserId}
                    customerName={item.customerName}
                    customerHandle={item.customerHandle}
                    metaLine={`Submitted on ${formatDate(item.createdAt)}${
                      item.myPendingSwapTarget
                        ? ` · Swap pending with ${item.myPendingSwapTarget.displayName} (${item.myPendingSwapTarget.handle})`
                        : ''
                    }`}
                    footer={
                      <>
                        {isMine && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="w-full sm:w-auto"
                            asChild
                          >
                            <Link to="/my-requests">Manage in My Requests</Link>
                          </Button>
                        )}
                        {canManageRequests &&
                          (item.status === 'pending' ||
                            item.status === 'taken') && (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={(event) =>
                                  openManage(
                                    item,
                                    'reject',
                                    event.currentTarget
                                  )
                                }
                              >
                                Reject
                              </Button>
                              <Button
                                size="sm"
                                onClick={(event) =>
                                  openManage(
                                    item,
                                    'complete',
                                    event.currentTarget
                                  )
                                }
                              >
                                Complete
                              </Button>
                            </>
                          )}
                        {canManageRequests &&
                          (item.status === 'completed' ||
                            item.status === 'rejected') && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={(event) =>
                                openManage(item, 'reopen', event.currentTarget)
                              }
                            >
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
          if (!open && !takeMutation.isPending) setTakeTarget(null)
        }}
      >
        <AlertDialogContent
          className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto"
          onCloseAutoFocus={restoreDialogFocus}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Take request?</AlertDialogTitle>
            <AlertDialogDescription className="space-y-1 [overflow-wrap:anywhere]">
              <span className="block">{takeTarget?.eventName}</span>
              {takeTarget && (
                <>
                  <span className="block">
                    {formatDate(takeTarget.eventDate)} · {takeTarget.eventTime}
                  </span>
                  <span className="block">
                    Album due {formatDate(takeTarget.defaultDeadline)}
                  </span>
                </>
              )}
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
              {takeMutation.isPending ? 'Taking…' : 'Take request'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={manageTarget !== null}
        onOpenChange={(open) => {
          if (!open && !manageMutation.isPending) setManageTarget(null)
        }}
      >
        <AlertDialogContent
          className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto"
          onCloseAutoFocus={restoreDialogFocus}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {manageTarget?.action === 'complete'
                ? 'Complete request'
                : manageTarget?.action === 'reject'
                  ? 'Reject request'
                  : 'Reopen request'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {manageTarget?.request.eventName}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {manageTarget?.action === 'complete' && (
            <div className="space-y-2 text-sm">
              {(!manageTarget.request.linkedAlbums?.length ||
                manageTarget.request.linkedAlbums.some(
                  (a) => a.reviewStatus !== 'approved'
                )) && (
                <p className="text-warning">
                  No approved album or some linked albums need review. You may
                  still complete the request.
                </p>
              )}
              {manageTarget.request.linkedAlbums?.map((a) => (
                <p key={a.id}>
                  {a.title} — {a.reviewStatus.replaceAll('_', ' ')}
                </p>
              ))}
            </div>
          )}
          {manageTarget?.action === 'reject' && (
            <label className="space-y-2 text-sm">
              Rejection reason
              <Textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={2000}
                placeholder="Reason shared with customer"
              />
            </label>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={manageMutation.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={
                manageMutation.isPending ||
                (manageTarget?.action === 'reject' && !reason.trim())
              }
              onClick={(event) => {
                event.preventDefault()
                if (manageTarget) manageMutation.mutate()
              }}
            >
              {manageTarget?.action === 'complete'
                ? 'Complete'
                : manageTarget?.action === 'reject'
                  ? 'Reject'
                  : 'Reopen'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageContainer>
  )
}
