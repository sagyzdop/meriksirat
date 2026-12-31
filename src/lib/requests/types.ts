import { z } from 'zod'
import type { PageInfo } from '@/lib/pagination'
import {
  MY_REQUEST_DISPLAY_STATUSES,
  PHOTO_REQUEST_STATUSES,
  type MyRequestDisplayStatus,
  type PhotoRequestStatus,
} from './status'

export type PhotographerSlotStatus = 'assigned' | 'replaced' | 'cancelled'

export interface RequestPhotographerInfo {
  userId: string
  displayName: string
  handle: string
  image: string | null
}

export interface MyRequestSummary {
  id: number
  requestId: number
  status: PhotographerSlotStatus
  requestStatus: PhotoRequestStatus
  displayStatus: MyRequestDisplayStatus
  eventName: string
  organization: string
  eventDate: string
  eventTime: string
  location: string
  reward: string
  effectiveDeadline: string
  assignedAt: string
  photographersNeeded: number
  photographerHandles: string[]
  photographerUserIds: string[]
  photographers: RequestPhotographerInfo[]
  customerName: string
  customerHandle: string
  rejectionReason: string | null
  pendingSwapTarget: {
    userId: string
    displayName: string
    handle: string
    requestedAt: string | null
  } | null
}

export interface IncomingSwapOffer {
  slotId: number
  requestId: number
  eventName: string
  organization: string
  eventDate: string
  eventTime: string
  location: string
  effectiveDeadline: string
  requesterName: string
  requesterHandle: string
  requestedAt: string | null
}

export interface SwapCandidate {
  id: string
  displayName: string
  handle: string
  image: string | null
  activeRequestCount: number
}

export type SwapCandidateSort =
  'name-asc' | 'name-desc' | 'handle-asc' | 'fewest-active'

export interface MyRequestsPayload {
  active: MyRequestSummary[]
  history: MyRequestSummary[]
  incomingSwaps: IncomingSwapOffer[]
  swapCandidates: SwapCandidate[]
}

export interface RequestSummary {
  id: number
  status: PhotoRequestStatus
  eventName: string
  organization: string
  eventDate: string
  eventTime: string
  location: string
  reward: string
  photographersNeeded: number
  defaultDeadline: string
  createdAt: string
  completedAt: string | null
  completedByName: string | null
  countsTowardSemesterTotal: boolean
  hasApprovedAlbum: boolean
  rejectedAt: string | null
  rejectedByName: string | null
  rejectionReason: string | null
  cancelledAt: string | null
  customerName: string
  customerHandle: string
  photographers: RequestPhotographerInfo[]
  mySlotId: number | null
  myPendingSwapTarget: {
    userId: string
    displayName: string
    handle: string
  } | null
}

export const REQUEST_SORT_FIELDS = [
  'eventDate',
  'defaultDeadline',
  'createdAt',
  'status',
] as const

export type RequestSortField = (typeof REQUEST_SORT_FIELDS)[number]

export const RequestFiltersSchema = z.object({
  search: z.string().optional(),
  status: z.array(z.enum(PHOTO_REQUEST_STATUSES)).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  page: z.coerce.number().min(1).optional().default(1),
  limit: z.coerce.number().min(1).max(100).optional().default(20),
  sortBy: z.enum(REQUEST_SORT_FIELDS).optional().default('eventDate'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('asc'),
})

export type RequestFilters = z.infer<typeof RequestFiltersSchema>

export interface PaginatedRequestsResponse {
  data: RequestSummary[]
  pagination: PageInfo
  canTakeRequests: boolean
  canManageRequests: boolean
}

export const MY_REQUEST_SORT_FIELDS = [
  'eventDate',
  'effectiveDeadline',
  'assignedAt',
] as const

export type MyRequestSortField = (typeof MY_REQUEST_SORT_FIELDS)[number]

export const MyRequestFiltersSchema = z.object({
  search: z.string().optional(),
  status: z.array(z.enum(MY_REQUEST_DISPLAY_STATUSES)).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  page: z.coerce.number().min(1).optional().default(1),
  limit: z.coerce.number().min(1).max(100).optional().default(20),
  sortBy: z.enum(MY_REQUEST_SORT_FIELDS).optional().default('eventDate'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('asc'),
})

export type MyRequestFilters = z.infer<typeof MyRequestFiltersSchema>

export const RequestIdSchema = z.object({
  requestId: z.number().int().positive(),
})

export const CompleteRequestSchema = z.object({
  requestId: z.number().int().positive(),
  countsTowardSemesterTotal: z.boolean().optional().default(false),
})

export const RejectRequestSchema = z.object({
  requestId: z.number().int().positive(),
  reason: z
    .string()
    .trim()
    .min(1, 'Enter a rejection reason.')
    .max(1000, 'Rejection reason must be 1000 characters or fewer.'),
})

export const ProposeSwapSchema = z.object({
  slotId: z.number().int().positive(),
  targetUserId: z.string().min(1, 'Select a member to swap with'),
})

export const SlotIdSchema = z.object({
  slotId: z.number().int().positive(),
})

export const RespondSwapSchema = z.object({
  slotId: z.number().int().positive(),
  accept: z.boolean(),
})
