import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { albumQueries } from '@/lib/albums/queries'
import { AlbumDataTable } from './components/album-data-table'
import { ReviewQueuePanel } from './components/review-queue-panel'
import { useAlbumBulkActions } from './components/use-album-bulk-actions'
import type { AlbumTableFilters } from './components/album-table-types'
import type { AdminAlbumRow } from '@/lib/albums/types'
import type { PaginationMeta } from '@/lib/pagination'

interface PageProps {
  albums: AdminAlbumRow[]
  pagination: PaginationMeta
  filters: AlbumTableFilters
  isLoading?: boolean
  canManageAlbums?: boolean
  canManageStorage?: boolean
  canReviewAlbums?: boolean
  canApprovePublication?: boolean
  onFiltersChange: (patch: Partial<AlbumTableFilters>) => void
}

export function Page({
  albums,
  pagination,
  filters,
  isLoading = false,
  canManageAlbums = false,
  canManageStorage = false,
  canReviewAlbums = false,
  canApprovePublication = false,
  onFiltersChange,
}: PageProps) {
  const queryClient = useQueryClient()
  const { onBulkAction, dialogs, resetToken } = useAlbumBulkActions()
  const showQueues = canReviewAlbums || canApprovePublication
  const { data: queueData, isFetching: queueFetching } = useQuery({
    ...albumQueries.reviewQueue(),
    enabled: showQueues,
  })

  const refreshAlbums = () => {
    queryClient.invalidateQueries({ queryKey: ['albums'], refetchType: 'all' })
  }

  const defaultTab =
    !canManageAlbums && !canManageStorage
      ? canReviewAlbums
        ? 'review'
        : 'publish'
      : 'all'

  if (!showQueues) {
    return (
      <>
        <AlbumDataTable
          albums={albums}
          pagination={pagination}
          filters={filters}
          isLoading={isLoading}
          canManageAlbums={canManageAlbums}
          canManageStorage={canManageStorage}
          selectionResetToken={resetToken}
          onBulkAction={onBulkAction}
          onFiltersChange={onFiltersChange}
        />
        {dialogs}
      </>
    )
  }

  const awaitingCount = queueData?.awaitingReview.length ?? 0
  const readyCount = queueData?.readyToPublish.length ?? 0

  return (
    <>
      <Tabs defaultValue={defaultTab} className="space-y-4">
        <TabsList variant="line">
          <TabsTrigger value="all">All Albums</TabsTrigger>
          {canReviewAlbums && (
            <TabsTrigger value="review" className="gap-1.5">
              Review Queue
              {awaitingCount > 0 && (
                <Badge variant="secondary" className="h-5 px-1.5 text-xs">
                  {awaitingCount}
                </Badge>
              )}
            </TabsTrigger>
          )}
          {canApprovePublication && (
            <TabsTrigger value="publish" className="gap-1.5">
              Publish &amp; Credit
              {readyCount > 0 && (
                <Badge variant="secondary" className="h-5 px-1.5 text-xs">
                  {readyCount}
                </Badge>
              )}
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="all">
          <AlbumDataTable
            albums={albums}
            pagination={pagination}
            filters={filters}
            isLoading={isLoading}
            canManageAlbums={canManageAlbums}
            canManageStorage={canManageStorage}
            selectionResetToken={resetToken}
            onBulkAction={onBulkAction}
            onFiltersChange={onFiltersChange}
          />
        </TabsContent>

        {canReviewAlbums && (
          <TabsContent value="review">
            <ReviewQueuePanel
              mode="review"
              items={queueData?.awaitingReview ?? []}
              publicChannelId={queueData?.publicChannelId ?? null}
              isLoading={queueFetching}
              onChanged={refreshAlbums}
            />
          </TabsContent>
        )}

        {canApprovePublication && (
          <TabsContent value="publish">
            <ReviewQueuePanel
              mode="publish"
              items={queueData?.readyToPublish ?? []}
              handledItems={queueData?.recentlyPublished ?? []}
              publicChannelId={queueData?.publicChannelId ?? null}
              isLoading={queueFetching}
              onChanged={refreshAlbums}
            />
          </TabsContent>
        )}
      </Tabs>
      {dialogs}
    </>
  )
}
