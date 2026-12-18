export type AlbumReviewStatus =
  'draft' | 'awaiting_review' | 'revision_required' | 'approved' | 'published'

export type PhotoRequestStatus =
  | 'pending'
  | 'partially_taken'
  | 'taken'
  | 'submitted'
  | 'revision_required'
  | 'quality_approved'
  | 'published'
  | 'cancelled'

export const REQUEST_STATUS_LABELS: Record<PhotoRequestStatus, string> = {
  pending: '⚪ Pending',
  partially_taken: '🟡 Partially assigned',
  taken: '🟢 Assigned',
  submitted: '🔵 Submitted',
  revision_required: '🟠 Revision required',
  quality_approved: '🟣 Quality approved',
  published: '✅ Published',
  cancelled: '🔴 Cancelled',
}

export interface DerivePhotoRequestStatusInput {
  cancelledAt: Date | null
  photographersNeeded: number
  activeAssignmentCount?: number
  albumReviewStatuses?: readonly AlbumReviewStatus[]
}

export function derivePhotoRequestStatus(
  input: DerivePhotoRequestStatusInput
): PhotoRequestStatus {
  if (input.cancelledAt) return 'cancelled'

  const reviews = input.albumReviewStatuses ?? []
  if (reviews.includes('published')) return 'published'
  if (reviews.includes('approved')) return 'quality_approved'
  if (reviews.includes('revision_required')) return 'revision_required'
  if (reviews.includes('awaiting_review')) return 'submitted'

  const assigned = input.activeAssignmentCount ?? 0
  if (assigned > 0 && assigned >= input.photographersNeeded) return 'taken'
  if (assigned > 0) return 'partially_taken'

  return 'pending'
}

export function canCancelPhotoRequest(status: PhotoRequestStatus): boolean {
  return status !== 'published' && status !== 'cancelled'
}
