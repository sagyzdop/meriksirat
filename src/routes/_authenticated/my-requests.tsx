import { createFileRoute, useRouterState } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { Page } from '@/components/my-requests'
import { stringArrayParam } from '@/lib/search-params'
import { MY_REQUEST_DISPLAY_STATUSES } from '@/lib/requests/status'
import { normalizeMyRequestFilters } from '@/lib/requests/list-filters'
import { requestQueries } from '@/lib/requests/queries'
import { MY_REQUEST_SORT_FIELDS } from '@/lib/requests/types'

const searchSchema = z.object({
  search: z.string().optional(),
  status: stringArrayParam(z.enum(MY_REQUEST_DISPLAY_STATUSES)),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
  sortBy: z.enum(MY_REQUEST_SORT_FIELDS).default('eventDate'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
})

export const Route = createFileRoute('/_authenticated/my-requests')({
  validateSearch: searchSchema,
  loader: async ({ context }) => {
    try {
      await context.queryClient.ensureQueryData(requestQueries.mine())
    } catch (error) {
      console.error('Failed to load requests:', error)
    }
  },
  component: RouteComponent,
})

function RouteComponent() {
  const search = Route.useSearch()
  const filters = normalizeMyRequestFilters(search)
  const { user } = Route.useRouteContext()
  const { data, isFetching, error } = useQuery(requestQueries.mine())
  const isRouterPending = useRouterState({
    select: (state) => state.status === 'pending',
  })

  return (
    <Page
      active={data?.active ?? []}
      history={data?.history ?? []}
      incomingSwaps={data?.incomingSwaps ?? []}
      swapCandidates={data?.swapCandidates ?? []}
      filters={filters}
      currentUserId={user.id}
      isLoading={isRouterPending || isFetching}
      error={error}
    />
  )
}
