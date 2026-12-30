import { queryOptions } from '@tanstack/react-query'
import { getRolesFn } from './functions'

export const roleQueries = {
  all: () => ['roles'] as const,
  list: () =>
    queryOptions({
      queryKey: ['roles', 'list'] as const,
      queryFn: () => getRolesFn(),
    }),
}
