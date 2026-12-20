export const REVIEW_STATUSES = [
  'draft',
  'awaiting_review',
  'revision_required',
  'approved',
] as const

export type ReviewStatus = (typeof REVIEW_STATUSES)[number]
export type ReviewAction = 'submit' | 'revision' | 'approve' | 'publish'
export const REVIEW_LABELS: Record<ReviewStatus, string> = {
  draft: 'Draft',
  awaiting_review: 'Awaiting review',
  revision_required: 'Revision required',
  approved: 'Approved',
}

export function nextReviewStatus(
  current: ReviewStatus,
  action: ReviewAction,
  actor: {
    isOwner: boolean
    canReview: boolean
    canPublish: boolean
    isAuthor?: boolean
    isAdmin?: boolean
  },
  feedback?: string
): ReviewStatus | null {
  const reviewer =
    actor.canReview && ((!actor.isAuthor && !actor.isOwner) || actor.isAdmin)
  switch (action) {
    case 'submit':
      return actor.isOwner &&
        (current === 'draft' || current === 'revision_required')
        ? 'awaiting_review'
        : null
    case 'revision':
      return reviewer &&
        (current === 'awaiting_review' || current === 'approved') &&
        !!feedback?.trim()
        ? 'revision_required'
        : null
    case 'approve':
      return reviewer && current === 'awaiting_review' ? 'approved' : null
    case 'publish':
      return actor.canPublish && current === 'approved' ? 'approved' : null
  }
}

export function isReviewQueueItem(album: {
  reviewStatus: ReviewStatus
  deletedAt: unknown
}): boolean {
  return album.deletedAt == null && album.reviewStatus === 'awaiting_review'
}

export function isPublicationQueueItem(album: {
  reviewStatus: ReviewStatus
  deletedAt: unknown
  listed: boolean
  publishedAt: unknown
}): boolean {
  return (
    album.deletedAt == null &&
    album.reviewStatus === 'approved' &&
    album.listed &&
    album.publishedAt == null
  )
}
