import { createFileRoute, useRouterState } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { Page } from '@/components/assignments'
import { stringArrayParam } from '@/lib/search-params'
import { ASSIGNMENT_DISPLAY_STATUSES } from '@/lib/requests/status'
import { normalizeAssignmentFilters } from '@/lib/requests/list-filters'
import { assignmentQueries } from '@/lib/requests/queries'
import { ASSIGNMENT_SORT_FIELDS } from '@/lib/requests/types'

const searchSchema = z.object({
  search: z.string().optional(),
  status: stringArrayParam(z.enum(ASSIGNMENT_DISPLAY_STATUSES)),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
  sortBy: z.enum(ASSIGNMENT_SORT_FIELDS).default('eventDate'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
})

export const Route = createFileRoute('/_authenticated/assignments')({
  validateSearch: searchSchema,
  loader: async ({ context }) => {
    try {
      await context.queryClient.ensureQueryData(assignmentQueries.mine())
    } catch (error) {
      console.error('Failed to load assignments:', error)
    }
  },
  component: RouteComponent,
})

function RouteComponent() {
  const search = Route.useSearch()
  const filters = normalizeAssignmentFilters(search)
  const { user } = Route.useRouteContext()
  const { data, isFetching, error } = useQuery(assignmentQueries.mine())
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
