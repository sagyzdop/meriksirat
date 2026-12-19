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

export const PHOTO_REQUEST_STATUSES = [
  'pending',
  'partially_taken',
  'taken',
  'submitted',
  'revision_required',
  'quality_approved',
  'published',
  'cancelled',
] as const satisfies readonly PhotoRequestStatus[]

export const DEFAULT_REQUEST_STATUS_FILTER = [
  'pending',
  'partially_taken',
  'taken',
  'submitted',
  'revision_required',
  'quality_approved',
] as const satisfies readonly PhotoRequestStatus[]

export type AssignmentDisplayStatus =
  Exclude<PhotoRequestStatus, 'pending'> | 'replaced'

export const ASSIGNMENT_DISPLAY_STATUSES = [
  'partially_taken',
  'taken',
  'submitted',
  'revision_required',
  'quality_approved',
  'published',
  'replaced',
  'cancelled',
] as const satisfies readonly AssignmentDisplayStatus[]

export const DEFAULT_ASSIGNMENT_STATUS_FILTER = [
  'partially_taken',
  'taken',
  'submitted',
  'revision_required',
  'quality_approved',
] as const satisfies readonly AssignmentDisplayStatus[]

export const REQUEST_STATUS_TEXT_LABELS: Record<PhotoRequestStatus, string> = {
  pending: 'Pending',
  partially_taken: 'Partially assigned',
  taken: 'Assigned',
  submitted: 'Submitted',
  revision_required: 'Revision required',
  quality_approved: 'Quality approved',
  published: 'Published',
  cancelled: 'Cancelled',
}

export const ASSIGNMENT_STATUS_TEXT_LABELS: Record<
  AssignmentDisplayStatus,
  string
> = {
  partially_taken: 'Partially assigned',
  taken: 'Assigned',
  submitted: 'Submitted',
  revision_required: 'Revision required',
  quality_approved: 'Quality approved',
  published: 'Published',
  replaced: 'Replaced',
  cancelled: 'Cancelled',
}

export function getAssignmentDisplayStatus(
  assignmentStatus: 'assigned' | 'replaced' | 'cancelled',
  requestStatus: PhotoRequestStatus
): AssignmentDisplayStatus {
  if (assignmentStatus === 'replaced') return 'replaced'
  if (assignmentStatus === 'cancelled' || requestStatus === 'cancelled') {
    return 'cancelled'
  }
  if (requestStatus === 'pending') return 'partially_taken'
  return requestStatus
}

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
