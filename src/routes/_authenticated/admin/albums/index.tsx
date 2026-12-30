import { createFileRoute, useRouterState } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { normalizeAlbumStatusFilter } from '@/lib/albums/status'
import { albumQueries } from '@/lib/albums/queries'
import { AdminAlbumSearchSchema } from '@/lib/search-params'
import { hasPermission } from '@/lib/roles/permissions'
import { ReviewQueue } from '@/components/admin/albums/review-queues'
import { Page } from '@/components/admin/albums'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

export const Route = createFileRoute('/_authenticated/admin/albums/')({
  validateSearch: AdminAlbumSearchSchema,
  loaderDeps: ({ search }) => ({ search }),
  loader: async ({ context, deps }) => {
    if (!hasPermission(context.user, 'canViewAlbumsAdmin')) return
    try {
      await context.queryClient.ensureQueryData(
        albumQueries.manage(normalizeAlbumStatusFilter(deps.search))
      )
    } catch (error) {
      console.error('Failed to load albums:', error)
    }
  },
  component: RouteComponent,
})

function RouteComponent() {
  const search = normalizeAlbumStatusFilter(Route.useSearch())
  const navigate = Route.useNavigate()
  const { user } = Route.useRouteContext()
  const canManage = hasPermission(user, 'canViewAlbumsAdmin')
  const { data, isFetching } = useQuery({
    ...albumQueries.manage(search),
    enabled: canManage,
  })
  const isRouterPending = useRouterState({
    select: (state) => state.status === 'pending',
  })

  const canReview = hasPermission(user, 'canReviewAlbums')
  const canPublish = hasPermission(user, 'canApprovePublication')
  return (
    <Tabs
      defaultValue={canManage ? 'all' : canReview ? 'review' : 'publication'}
      className="gap-4 min-w-0"
    >
      <TabsList
        variant="line"
        className="max-w-full justify-start overflow-x-auto gap-0 sm:gap-1 [&>[data-slot=tabs-trigger]]:shrink-0 [&>[data-slot=tabs-trigger]]:px-1.5 sm:[&>[data-slot=tabs-trigger]]:px-2"
      >
        {canManage && <TabsTrigger value="all">All albums</TabsTrigger>}
        {canReview && <TabsTrigger value="review">Review queue</TabsTrigger>}
        {canReview && <TabsTrigger value="approved">Approved</TabsTrigger>}
        {canPublish && (
          <TabsTrigger value="publication">Publication</TabsTrigger>
        )}
      </TabsList>
      {canReview && (
        <TabsContent value="review">
          <ReviewQueue queue="review" />
        </TabsContent>
      )}
      {canReview && (
        <TabsContent value="approved">
          <ReviewQueue queue="approved" />
        </TabsContent>
      )}
      {canPublish && (
        <TabsContent value="publication">
          <ReviewQueue queue="publication" />
        </TabsContent>
      )}
      {canManage && (
        <TabsContent value="all">
          <Page
            albums={data?.albums ?? []}
            pagination={
              data?.pagination ?? {
                page: search.page,
                limit: search.limit,
                totalCount: 0,
                totalPages: 0,
              }
            }
            filters={search}
            isLoading={isRouterPending || isFetching}
            onFiltersChange={(patch) =>
              navigate({ search: (prev) => ({ ...prev, ...patch }) })
            }
          />
        </TabsContent>
      )}
    </Tabs>
  )
}
