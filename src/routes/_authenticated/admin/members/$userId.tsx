import { createFileRoute, useRouterState } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import {
  AdminAlbumFiltersShape,
  ADMIN_ALBUM_SORT_FIELDS,
} from '@/lib/search-params'
import { getAdminUserByIdFn } from '@/lib/user'
import { hasPermission, isAdmin, roleQueries } from '@/lib/roles'
import { adminDashboardQueries } from '@/lib/admin/dashboard-queries'
import { Page } from '@/components/admin/members/$userId'
import { LoadingOverlay } from '@/components/shared/loading-overlay'
import type { AdminUserAlbumsFilters } from '@/lib/admin/dashboard-types'
import { UserError } from '@/lib/user-error'

const searchSchema = z.object({
  albumSearch: AdminAlbumFiltersShape.search,
  albumStatus: AdminAlbumFiltersShape.status,
  albumStorage: AdminAlbumFiltersShape.storage,
  albumStartDate: AdminAlbumFiltersShape.startDate,
  albumEndDate: AdminAlbumFiltersShape.endDate,
  albumPage: z.coerce.number().min(1).default(1),
  albumLimit: z.coerce.number().min(1).max(100).default(10),
  albumSortBy: z.enum(ADMIN_ALBUM_SORT_FIELDS).default('createdAt'),
  albumSortOrder: z.enum(['asc', 'desc']).default('desc'),
})

type UserDetailSearch = z.infer<typeof searchSchema>

function userAlbumsFilters(
  userId: string,
  search: UserDetailSearch
): AdminUserAlbumsFilters {
  return {
    userId,
    search: search.albumSearch,
    status: search.albumStatus,
    storage: search.albumStorage,
    startDate: search.albumStartDate,
    endDate: search.albumEndDate,
    page: search.albumPage,
    limit: search.albumLimit,
    sortBy: search.albumSortBy,
    sortOrder: search.albumSortOrder,
  }
}

export const Route = createFileRoute('/_authenticated/admin/members/$userId')({
  beforeLoad: ({ context }) => {
    if (!hasPermission(context.adminUser, 'canManageMembers')) {
      throw new UserError('Page not found')
    }
  },
  component: RouteComponent,
  validateSearch: searchSchema,
  loader: async ({ params, context }) => {
    const userId = params.userId
    if (!userId) {
      throw new UserError('User ID is required')
    }

    try {
      const [user] = await Promise.all([
        getAdminUserByIdFn({ data: { userId } }),
        isAdmin(context.adminUser)
          ? context.queryClient.ensureQueryData(roleQueries.list())
          : Promise.resolve(null),
      ])

      if (!user) {
        throw new UserError('User not found')
      }

      return { user: { ...user, birthday: user.birthday as string | null } }
    } catch (error) {
      console.error('Failed to load user:', error)
      throw new UserError('Failed to load user data')
    }
  },
})

function RouteComponent() {
  const { user } = Route.useLoaderData()
  const { user: viewer } = Route.useRouteContext()
  const search = Route.useSearch()
  const isRouterPending = useRouterState({
    select: (state) => state.status === 'pending',
  })

  const canManageRoles = isAdmin(viewer)
  const { data: allRoles = [] } = useQuery({
    ...roleQueries.list(),
    enabled: canManageRoles,
  })
  const { data: albumsResponse, isFetching } = useQuery(
    adminDashboardQueries.userAlbums(userAlbumsFilters(user.id, search))
  )

  return (
    <div className="relative">
      {isRouterPending && <LoadingOverlay />}
      <Page
        user={user}
        allRoles={allRoles}
        canManageRoles={canManageRoles}
        canBan={isAdmin(viewer)}
        viewerId={viewer.id}
        albums={albumsResponse?.albums ?? []}
        albumsPagination={
          albumsResponse?.pagination ?? {
            page: search.albumPage,
            limit: search.albumLimit,
            totalCount: 0,
            totalPages: 0,
          }
        }
        albumsSearch={search}
        albumsIsLoading={isRouterPending || isFetching}
      />
    </div>
  )
}
