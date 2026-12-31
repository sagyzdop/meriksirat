import * as React from 'react'
import { Link } from '@tanstack/react-router'
import { ExternalLink, Images, Send } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { LoadingOverlay } from '@/components/shared/loading-overlay'
import { AlbumReviewBadge } from '@/components/albums/album-review-badge'
import {
  PublishAlbumDialog,
  ReviewAlbumDialog,
} from '@/components/albums/album-review-dialogs'
import { formatUtcDate } from '@/lib/format'
import type { ReviewQueueItem } from '@/lib/albums/types'
import { formatTelegramUsername } from '@/lib/utils'

interface ReviewQueuePanelProps {
  mode: 'review' | 'publish'
  items: ReviewQueueItem[]
  handledItems?: ReviewQueueItem[]
  publicChannelId: string | null
  isLoading?: boolean
  onChanged: () => void
}

export function ReviewQueuePanel({
  mode,
  items,
  handledItems = [],
  publicChannelId,
  isLoading = false,
  onChanged,
}: ReviewQueuePanelProps) {
  const [reviewTarget, setReviewTarget] =
    React.useState<ReviewQueueItem | null>(null)
  const [publishTarget, setPublishTarget] =
    React.useState<ReviewQueueItem | null>(null)

  return (
    <div className="relative space-y-6">
      {isLoading && <LoadingOverlay />}

      {!isLoading && items.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Images />
            </EmptyMedia>
            <EmptyTitle>
              {mode === 'review'
                ? 'Review queue is empty'
                : 'No albums waiting for Internal'}
            </EmptyTitle>
            <EmptyDescription>
              {mode === 'review'
                ? 'Submitted albums waiting for QT quality review will appear here.'
                : 'Quality-approved albums waiting for listing, semester credit, or Telegram posting will appear here.'}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <QueueRowCard
              key={item.id}
              item={item}
              showPublicationBadges={
                mode === 'publish' && !!item.publicationDecidedAt
              }
              action={
                mode === 'review' ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setReviewTarget(item)}
                  >
                    Review
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setPublishTarget(item)}
                  >
                    <Send />
                    Publish &amp; credit
                  </Button>
                )
              }
            />
          ))}
        </div>
      )}

      {mode === 'publish' && handledItems.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground">
            Recently published &amp; credited ({handledItems.length})
          </h3>
          <div className="space-y-3">
            {handledItems.map((item) => (
              <QueueRowCard
                key={item.id}
                item={item}
                showPublicationBadges
                action={
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setPublishTarget(item)}
                  >
                    Edit / post
                  </Button>
                }
              />
            ))}
          </div>
        </div>
      )}

      <ReviewAlbumDialog
        album={reviewTarget}
        open={reviewTarget !== null}
        onOpenChange={(open) => {
          if (!open) setReviewTarget(null)
        }}
        onCompleted={onChanged}
      />

      <PublishAlbumDialog
        album={publishTarget}
        publicChannelId={publicChannelId}
        open={publishTarget !== null}
        onOpenChange={(open) => {
          if (!open) setPublishTarget(null)
        }}
        onCompleted={onChanged}
      />
    </div>
  )
}

function QueueRowCard({
  item,
  showPublicationBadges = false,
  action,
}: {
  item: ReviewQueueItem
  showPublicationBadges?: boolean
  action: React.ReactNode
}) {
  const authorNames = item.authors
    .map((a) => formatTelegramUsername(a.telegramUsername) ?? a.name)
    .join(', ')

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/albums/$albumId"
            params={{ albumId: item.id }}
            className="inline-flex items-center gap-1.5 font-medium hover:underline"
          >
            <span>{item.title}</span>
            <ExternalLink className="size-3.5 text-muted-foreground" />
          </Link>
          <AlbumReviewBadge status={item.reviewStatus} />
          {item.requestId !== null ? (
            <Badge variant="outline">Request #{item.requestId}</Badge>
          ) : (
            <Badge variant="secondary">Self-initiative</Badge>
          )}
          {showPublicationBadges && (
            <>
              <Badge variant={item.listed ? 'secondary' : 'outline'}>
                {item.listed ? 'Listed' : 'Unlisted'}
              </Badge>
              <Badge
                variant={
                  item.countsTowardSemesterTotal ? 'secondary' : 'outline'
                }
              >
                {item.countsTowardSemesterTotal ? 'Counts' : 'Excluded'}
              </Badge>
              {item.postedAt && (
                <Badge variant="outline">
                  Posted {formatUtcDate(item.postedAt)}
                </Badge>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span>{item.event || 'No event'}</span>
          <span aria-hidden="true">·</span>
          <span>Event date {formatUtcDate(item.eventDate)}</span>
          <span aria-hidden="true">·</span>
          <span>
            {item.photoCount} photo{item.photoCount === 1 ? '' : 's'}
          </span>
          <span aria-hidden="true">·</span>
          <span>Authors: {authorNames}</span>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Button type="button" size="sm" variant="outline" asChild>
          <Link to="/albums/$albumId" params={{ albumId: item.id }}>
            Inspect
          </Link>
        </Button>
        {action}
      </div>
    </div>
  )
}
