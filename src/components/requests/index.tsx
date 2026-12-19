import * as React from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Camera,
  ClipboardList,
  X,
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
import { takeRequestFn } from '@/lib/requests/functions'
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
  currentUserId,
  isLoading = false,
  error,
}: PageProps) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [takeTarget, setTakeTarget] = React.useState<RequestSummary | null>(
    null
  )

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
              const hasOpenSlot =
                item.status === 'pending' || item.status === 'partially_taken'
              const isMine = item.myAssignmentId !== null
              const canTake = hasOpenSlot && !isMine && canTakeRequests
              const isOverdue = isRequestDeadlineOverdue(
                item.defaultDeadline,
                item.status
              )
              const photographerLabels = item.assignedPhotographers.map((p) =>
                p.userId === currentUserId ? `${p.handle} (You)` : p.handle
              )

              return (
                <RequestCollapsibleRow
                  key={item.id}
                  requestId={item.id}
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
                        onClick={() => setTakeTarget(item)}
                      >
                        <Camera className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Take</span>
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
                    photographersNeeded={item.photographersNeeded}
                    assignedPhotographers={photographerLabels}
                    customerName={item.customerName}
                    customerHandle={item.customerHandle}
                    metaLine={`Submitted on ${formatDate(item.createdAt)}${
                      item.myPendingSwapTarget
                        ? ` · Swap pending with ${item.myPendingSwapTarget.displayName} (${item.myPendingSwapTarget.handle})`
                        : ''
                    }`}
                    footer={
                      <>
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                          {isMine && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="w-full sm:w-auto"
                              asChild
                            >
                              <Link to="/assignments">
                                <ClipboardList className="mr-1.5 h-3.5 w-3.5" />
                                Manage in My Assignments
                              </Link>
                            </Button>
                          )}
                        </div>
                        <div className="flex flex-col gap-2 sm:ml-auto sm:flex-row sm:items-center">
                          {canTake && (
                            <Button
                              size="sm"
                              className="w-full sm:w-auto"
                              disabled={takeMutation.isPending}
                              onClick={() => setTakeTarget(item)}
                            >
                              <Camera className="mr-1.5 h-3.5 w-3.5" />
                              Take request
                            </Button>
                          )}
                        </div>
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
            <AlertDialogTitle>Take Request #{takeTarget?.id}?</AlertDialogTitle>
            <AlertDialogDescription>
              {takeTarget
                ? `You will be assigned as a photographer for ${takeTarget.eventName} (${formatDate(takeTarget.eventDate)} · ${takeTarget.eventTime}). Default album deadline is ${formatDate(takeTarget.defaultDeadline)}.`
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
    </PageContainer>
  )
}
