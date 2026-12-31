import { todayInClubTimezone } from '@/lib/requests/validation'

export const ALBUM_REVIEW_STATUSES = [
  'draft',
  'awaiting_review',
  'revision_required',
  'approved',
] as const

export type AlbumReviewStatus = (typeof ALBUM_REVIEW_STATUSES)[number]

export interface AlbumReviewStatusInfo {
  label: string
  description: string
  color: string
  dot: string
}

export const ALBUM_REVIEW_STATUS_INFO: Record<
  AlbumReviewStatus,
  AlbumReviewStatusInfo
> = {
  draft: {
    label: 'Draft',
    description: 'Not submitted for review yet.',
    color: 'bg-muted text-muted-foreground border-border',
    dot: 'bg-muted-foreground',
  },
  awaiting_review: {
    label: 'Awaiting review',
    description: 'Submitted and waiting for a reviewer.',
    color: 'bg-info-subtle text-info border-info',
    dot: 'bg-info',
  },
  revision_required: {
    label: 'Revision required',
    description: 'Sent back by a reviewer with feedback.',
    color: 'bg-warning-subtle text-warning border-warning',
    dot: 'bg-warning',
  },
  approved: {
    label: 'Approved',
    description: 'Approved by a reviewer.',
    color: 'bg-success-subtle text-success border-success',
    dot: 'bg-success',
  },
}

export function canSubmitAlbumForReview(
  reviewStatus: AlbumReviewStatus
): boolean {
  return reviewStatus === 'draft' || reviewStatus === 'revision_required'
}

export function canApproveAlbum(input: {
  reviewerId: string
  reviewerRole?: string | null
  ownerUserId: string
  coAuthorIds: readonly string[]
}): boolean {
  if (input.reviewerRole === 'admin') return true
  if (input.reviewerId === input.ownerUserId) return false
  return !input.coAuthorIds.includes(input.reviewerId)
}

export function defaultCountsTowardSemesterTotal(
  requestId: number | null | undefined
): boolean {
  return requestId != null
}

export function canEditAlbumRequestLink(input: {
  reviewStatus: AlbumReviewStatus
  canManageOrReview: boolean
}): boolean {
  return input.reviewStatus !== 'approved' || input.canManageOrReview
}

export function isAlbumPubliclyListed(album: {
  deletedAt?: Date | string | null
  reviewStatus: AlbumReviewStatus
  listed: boolean
}): boolean {
  return !album.deletedAt && album.reviewStatus === 'approved' && album.listed
}

function addIsoDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

export function defaultRevisionDeadlineIso(
  currentDeadline: Date | string | null | undefined,
  now: Date = new Date()
): string {
  const today = todayInClubTimezone(now)
  if (currentDeadline) {
    const parsed =
      typeof currentDeadline === 'string'
        ? new Date(currentDeadline)
        : currentDeadline
    if (!Number.isNaN(parsed.getTime())) {
      const currentIso = parsed.toISOString().slice(0, 10)
      if (currentIso > today) {
        return currentIso
      }
    }
  }
  return addIsoDays(today, 3)
}
