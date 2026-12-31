import { Badge } from '@/components/ui/badge'
import {
  ALBUM_REVIEW_STATUS_INFO,
  type AlbumReviewStatus,
} from '@/lib/albums/review'
import { cn } from '@/lib/utils'

interface AlbumReviewBadgeProps {
  status: AlbumReviewStatus
  className?: string
}

export function AlbumReviewBadge({ status, className }: AlbumReviewBadgeProps) {
  const info =
    ALBUM_REVIEW_STATUS_INFO[status] ?? ALBUM_REVIEW_STATUS_INFO.draft
  return (
    <Badge
      variant="outline"
      className={cn(
        'h-6 shrink-0 gap-1.5 rounded-full px-2.5 text-xs font-medium',
        info.color,
        className
      )}
      title={info.description}
    >
      <span
        className={cn('size-1.5 shrink-0 rounded-full', info.dot)}
        aria-hidden="true"
      />
      <span>{info.label}</span>
    </Badge>
  )
}
