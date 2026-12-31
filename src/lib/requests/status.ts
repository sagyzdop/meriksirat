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

export type MyRequestDisplayStatus = PhotoRequestStatus | 'replaced'

export const MY_REQUEST_DISPLAY_STATUSES = [
  'pending',
  'taken',
  'completed',
  'rejected',
  'replaced',
  'cancelled',
] as const satisfies readonly MyRequestDisplayStatus[]

export const DEFAULT_MY_REQUEST_STATUS_FILTER = [
  'pending',
  'taken',
] as const satisfies readonly MyRequestDisplayStatus[]

export const REQUEST_STATUS_TEXT_LABELS: Record<PhotoRequestStatus, string> = {
  pending: 'Pending',
  taken: 'Taken',
  completed: 'Completed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
}

export const MY_REQUEST_STATUS_TEXT_LABELS: Record<
  MyRequestDisplayStatus,
  string
> = {
  ...REQUEST_STATUS_TEXT_LABELS,
  replaced: 'Replaced',
}

export const REQUEST_STATUS_LABELS: Record<PhotoRequestStatus, string> = {
  pending: '⚪ Pending',
  taken: '🟢 Taken',
  completed: '✅ Completed',
  rejected: '⛔ Rejected',
  cancelled: '🔴 Cancelled',
}

export interface RequestClosureTimestamps {
  cancelledAt?: Date | null
  completedAt?: Date | null
  rejectedAt?: Date | null
}

export function isRequestOpen(request: RequestClosureTimestamps): boolean {
  return !request.cancelledAt && !request.completedAt && !request.rejectedAt
}

export function isRequestClosed(request: RequestClosureTimestamps): boolean {
  return !isRequestOpen(request)
}

export function getMyRequestDisplayStatus(
  slotStatus: 'assigned' | 'replaced' | 'cancelled',
  requestStatus: PhotoRequestStatus
): MyRequestDisplayStatus {
  if (slotStatus === 'replaced') return 'replaced'
  if (requestStatus === 'rejected') return 'rejected'
  if (slotStatus === 'cancelled' || requestStatus === 'cancelled') {
    return 'cancelled'
  }
  return requestStatus
}

export interface DerivePhotoRequestStatusInput extends RequestClosureTimestamps {
  photographersNeeded: number
  activePhotographerCount?: number
}

export function derivePhotoRequestStatus(
  input: DerivePhotoRequestStatusInput
): PhotoRequestStatus {
  if (input.cancelledAt) return 'cancelled'
  if (input.rejectedAt) return 'rejected'
  if (input.completedAt) return 'completed'

  const active = input.activePhotographerCount ?? 0
  if (input.photographersNeeded > 0 && active >= input.photographersNeeded) {
    return 'taken'
  }

  return 'pending'
}

export function canCancelPhotoRequest(status: PhotoRequestStatus): boolean {
  return status === 'pending' || status === 'taken'
}
