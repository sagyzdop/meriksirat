export const PHOTO_REQUEST_STATUSES = [
  'pending',
  'taken',
  'completed',
  'rejected',
  'cancelled',
] as const

export type PhotoRequestStatus = (typeof PHOTO_REQUEST_STATUSES)[number]

export const DEFAULT_REQUEST_STATUS_FILTER = [
  'pending',
  'taken',
] as const satisfies readonly PhotoRequestStatus[]

export type AssignmentDisplayStatus = PhotoRequestStatus | 'replaced'

export const ASSIGNMENT_DISPLAY_STATUSES = [
  ...PHOTO_REQUEST_STATUSES,
  'replaced',
] as const satisfies readonly AssignmentDisplayStatus[]

export const DEFAULT_ASSIGNMENT_STATUS_FILTER = [
  'pending',
  'taken',
] as const satisfies readonly AssignmentDisplayStatus[]

export const REQUEST_STATUS_TEXT_LABELS: Record<PhotoRequestStatus, string> = {
  pending: 'Pending',
  taken: 'Taken',
  completed: 'Completed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
}

export const ASSIGNMENT_STATUS_TEXT_LABELS: Record<
  AssignmentDisplayStatus,
  string
> = {
  ...REQUEST_STATUS_TEXT_LABELS,
  replaced: 'Replaced',
}

export function getAssignmentDisplayStatus(
  assignmentStatus: 'assigned' | 'replaced' | 'cancelled',
  requestStatus: PhotoRequestStatus
): AssignmentDisplayStatus {
  if (assignmentStatus === 'replaced') return 'replaced'
  if (requestStatus === 'rejected') return 'rejected'
  if (assignmentStatus === 'cancelled' || requestStatus === 'cancelled')
    return 'cancelled'
  return requestStatus
}

export const REQUEST_STATUS_LABELS = REQUEST_STATUS_TEXT_LABELS

export interface DerivePhotoRequestStatusInput {
  cancelledAt?: Date | null
  completedAt?: Date | null
  rejectedAt?: Date | null
  photographersNeeded: number
  activeAssignmentCount?: number
}

export function isRequestOpen(request: {
  cancelledAt?: Date | null
  completedAt?: Date | null
  rejectedAt?: Date | null
}): boolean {
  return !request.cancelledAt && !request.completedAt && !request.rejectedAt
}

export function derivePhotoRequestStatus(
  input: DerivePhotoRequestStatusInput
): PhotoRequestStatus {
  if (input.cancelledAt) return 'cancelled'
  if (input.rejectedAt) return 'rejected'
  if (input.completedAt) return 'completed'
  return (input.activeAssignmentCount ?? 0) >= input.photographersNeeded
    ? 'taken'
    : 'pending'
}

export function canCancelPhotoRequest(status: PhotoRequestStatus): boolean {
  return status === 'pending' || status === 'taken'
}
