import { queryOptions } from '@tanstack/react-query'
import { getMyAssignmentsFn } from './functions'

export const assignmentQueries = {
  mine: () =>
    queryOptions({
      queryKey: ['assignments', 'mine'] as const,
      queryFn: () => getMyAssignmentsFn(),
    }),
}
