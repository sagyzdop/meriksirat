import { createFileRoute, useRouterState } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { Page } from '@/components/requests'
import { stringArrayParam } from '@/lib/search-params'
import { PHOTO_REQUEST_STATUSES } from '@/lib/requests/status'
import { normalizeRequestFilters } from '@/lib/requests/list-filters'
import { emptyRequestsResponse, requestQueries } from '@/lib/requests/queries'
import { REQUEST_SORT_FIELDS } from '@/lib/requests/types'

const searchSchema = z.object({
  search: z.string().optional(),
  status: stringArrayParam(z.enum(PHOTO_REQUEST_STATUSES)),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
  sortBy: z.enum(REQUEST_SORT_FIELDS).default('eventDate'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
})

export const Route = createFileRoute('/_authenticated/requests')({
  component: RouteComponent,
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ search }),
  loader: async ({ deps, context }) => {
    try {
      await context.queryClient.ensureQueryData(
        requestQueries.list(normalizeRequestFilters(deps.search))
      )
    } catch (error) {
      console.error('Failed to load requests:', error)
    }
  },
})

function RouteComponent() {
  const search = Route.useSearch()
  const filters = normalizeRequestFilters(search)
  const { user } = Route.useRouteContext()
  const { data, isFetching, error } = useQuery(requestQueries.list(filters))
  const response = data ?? emptyRequestsResponse(filters)
  const isRouterPending = useRouterState({
    select: (state) => state.status === 'pending',
  })

  return (
    <Page
      requests={response.data}
      pagination={response.pagination}
      filters={filters}
      canTakeRequests={response.canTakeRequests}
      canManageRequests={response.canManageRequests}
      currentUserId={user.id}
      isLoading={isRouterPending || isFetching}
      error={error}
    />
  )
}
