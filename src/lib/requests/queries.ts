import { queryOptions } from '@tanstack/react-query'
import { getAllRequestsFn, getMyAssignmentsFn } from './functions'
import type { PaginatedRequestsResponse, RequestFilters } from './types'

export function emptyRequestsResponse(filters: {
  page: number
  limit: number
}): PaginatedRequestsResponse {
  return {
    data: [],
    pagination: {
      page: filters.page,
      limit: filters.limit,
      total: 0,
      totalPages: 0,
      hasNext: false,
      hasPrev: false,
    },
    canTakeRequests: false,
    canManageRequests: false,
  }
}

export const assignmentQueries = {
  all: ['assignments'] as const,
  mine: () =>
    queryOptions({
      queryKey: ['assignments', 'mine'] as const,
      queryFn: () => getMyAssignmentsFn(),
    }),
}

export const requestQueries = {
  all: ['requests'] as const,
  lists: () => ['requests', 'list'] as const,
  list: (filters: RequestFilters) =>
    queryOptions({
      queryKey: [...requestQueries.lists(), filters],
      queryFn: async (): Promise<PaginatedRequestsResponse> =>
        (await getAllRequestsFn({ data: filters })) ??
        emptyRequestsResponse(filters),
    }),
}
