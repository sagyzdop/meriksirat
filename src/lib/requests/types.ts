import { z } from 'zod'
import type { PhotoRequestStatus } from './status'

export type AssignmentStatus = 'assigned' | 'replaced' | 'cancelled'

export interface AssignmentSummary {
  id: number
  requestId: number
  status: AssignmentStatus
  requestStatus: PhotoRequestStatus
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
}

export interface MyAssignmentsPayload {
  active: AssignmentSummary[]
  history: AssignmentSummary[]
  incomingSwaps: IncomingSwapOffer[]
  swapCandidates: SwapCandidate[]
}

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
