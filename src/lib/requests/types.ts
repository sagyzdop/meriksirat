import { z } from 'zod'
import type { PageInfo } from '@/lib/pagination'
import {
  ASSIGNMENT_DISPLAY_STATUSES,
  PHOTO_REQUEST_STATUSES,
  type AssignmentDisplayStatus,
  type PhotoRequestStatus,
} from './status'

export type AssignmentStatus = 'assigned' | 'replaced' | 'cancelled'

export interface AssignmentSummary {
  id: number
  requestId: number
  status: AssignmentStatus
  requestStatus: PhotoRequestStatus
  displayStatus: AssignmentDisplayStatus
  eventName: string
  organization: string
  eventDate: string
  eventTime: string
  location: string
  reward: string
  effectiveDeadline: string
  assignedAt: string
  photographersNeeded: number
  assignedPhotographers: string[]
  assignedUserIds: string[]
  photographers: RequestAssignedPhotographer[]
  customerName: string
  customerHandle: string
  pendingSwapTarget: {
    userId: string
    displayName: string
    handle: string
    requestedAt: string | null
  } | null
}

export interface IncomingSwapOffer {
  assignmentId: number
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
  activeAssignmentCount: number
}

export type SwapCandidateSort =
  'name-asc' | 'name-desc' | 'handle-asc' | 'fewest-active'

export interface MyAssignmentsPayload {
  active: AssignmentSummary[]
  history: AssignmentSummary[]
  incomingSwaps: IncomingSwapOffer[]
  swapCandidates: SwapCandidate[]
}

export interface RequestAssignedPhotographer {
  userId: string
  displayName: string
  handle: string
  image: string | null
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
  cancelledAt: string | null
  rejectionReason?: string | null
  updatedAt?: string
  linkedAlbums?: { id: string; title: string; reviewStatus: string }[]
  customerName: string
  customerHandle: string
  assignedPhotographers: RequestAssignedPhotographer[]
  myAssignmentId: number | null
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
  canManageRequests?: boolean
}

export const ASSIGNMENT_SORT_FIELDS = [
  'eventDate',
  'effectiveDeadline',
  'assignedAt',
] as const

export type AssignmentSortField = (typeof ASSIGNMENT_SORT_FIELDS)[number]

export const AssignmentFiltersSchema = z.object({
  search: z.string().optional(),
  status: z.array(z.enum(ASSIGNMENT_DISPLAY_STATUSES)).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  page: z.coerce.number().min(1).optional().default(1),
  limit: z.coerce.number().min(1).max(100).optional().default(20),
  sortBy: z.enum(ASSIGNMENT_SORT_FIELDS).optional().default('eventDate'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('asc'),
})

export type AssignmentFilters = z.infer<typeof AssignmentFiltersSchema>

export const RequestIdSchema = z.object({
  requestId: z.number().int().positive(),
})

export const ProposeSwapSchema = z.object({
  assignmentId: z.number().int().positive(),
  targetUserId: z.string().min(1, 'Select a member to swap with'),
})

export const AssignmentIdSchema = z.object({
  assignmentId: z.number().int().positive(),
})

export const RespondSwapSchema = z.object({
  assignmentId: z.number().int().positive(),
  accept: z.boolean(),
})

export const ManageRequestSchema = z.object({
  requestId: z.number().int().positive(),
  action: z.enum(['complete', 'reject', 'reopen']),
  reason: z.string().trim().max(2000).optional(),
  confirmIncompleteAlbums: z.boolean().optional(),
  expectedUpdatedAt: z.string().datetime(),
})
