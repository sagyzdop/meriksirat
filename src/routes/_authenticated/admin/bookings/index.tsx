import { createFileRoute, useRouterState } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Page } from '@/components/admin/bookings/index'
import {
  bookingsQueries,
  emptyBookingsResponse,
  normalizeBookingFilters,
} from '@/lib/booking'
import { z } from 'zod'
import { hasPermission } from '@/lib/roles'
import { stringArrayParam } from '@/lib/search-params'
import { UserError } from '@/lib/user-error'

const searchSchema = z.object({
  status: stringArrayParam(
    z.enum([
      'booked',
      'active',
      'returned',
      'cancelled',
      'overdue',
      'partially_returned',
    ])
  ),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  page: z.coerce.number().default(1),
  limit: z.coerce.number().default(50),
  sortBy: z
    .enum(['startTime', 'endTime', 'status', 'createdAt'])
    .default('startTime'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
})

export const Route = createFileRoute('/_authenticated/admin/bookings/')({
  beforeLoad: ({ context }) => {
    if (!hasPermission(context.adminUser, 'canManageBookings')) {
      throw new UserError('Page not found')
    }
  },
  component: RouteComponent,
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ search }),
  loader: async ({ deps, context }) => {
    try {
      await context.queryClient.ensureQueryData(
        bookingsQueries.adminList(normalizeBookingFilters(deps.search))
      )
    } catch (error) {
      console.error('Failed to load bookings:', error)
    }
  },
})

function RouteComponent() {
  const search = Route.useSearch()
  const filters = normalizeBookingFilters(search)
  const { data, isFetching } = useQuery(bookingsQueries.adminList(filters))
  const response = data ?? emptyBookingsResponse(filters)
  const isRouterPending = useRouterState({
    select: (state) => state.status === 'pending',
  })

  return (
    <Page
      bookings={response.data}
      pagination={response.pagination}
      filters={filters}
      isLoading={isRouterPending || isFetching}
    />
  )
}
