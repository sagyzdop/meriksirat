import { describe, expect, it } from 'vitest'
import {
  filterAndSortAssignments,
  filterAndSortRequests,
  filterAndSortSwapCandidates,
  isAssignmentFilterActive,
  isRequestFilterActive,
  normalizeAssignmentFilters,
  normalizeRequestFilters,
} from '@/lib/requests/list-filters'
import {
  DEFAULT_ASSIGNMENT_STATUS_FILTER,
  DEFAULT_REQUEST_STATUS_FILTER,
  getAssignmentDisplayStatus,
} from '@/lib/requests/status'
import { formatRequestStatusBadgeLabel } from '@/components/shared/request-status-badge'
import type {
  AssignmentFilters,
  AssignmentSummary,
  RequestFilters,
  RequestSummary,
  SwapCandidate,
} from '@/lib/requests/types'

const sampleRequests: RequestSummary[] = [
  {
    id: 10,
    status: 'pending',
    eventName: 'Spring Concert',
    organization: 'Music Club',
    eventDate: '2026-04-20T00:00:00.000Z',
    eventTime: '18:00',
    location: 'Main Hall',
    reward: 'Dinner',
    photographersNeeded: 2,
    defaultDeadline: '2026-05-04T00:00:00.000Z',
    createdAt: '2026-04-01T10:00:00.000Z',
    cancelledAt: null,
    customerName: 'Aida',
    customerHandle: '@aida_nu',
    assignedPhotographers: [],
    myAssignmentId: null,
    myPendingSwapTarget: null,
  },
  {
    id: 11,
    status: 'partially_taken',
    eventName: 'Tech Hackathon',
    organization: 'ACM',
    eventDate: '2026-04-15T00:00:00.000Z',
    eventTime: '10:00',
    location: 'C2 Atrium',
    reward: 'Pizza',
    photographersNeeded: 2,
    defaultDeadline: '2026-04-29T00:00:00.000Z',
    createdAt: '2026-04-02T10:00:00.000Z',
    cancelledAt: null,
    customerName: 'Timur',
    customerHandle: '@timur_acm',
    assignedPhotographers: [
      { userId: 'u1', displayName: 'Alikhan', handle: '@alikhan', image: null },
    ],
    myAssignmentId: 5,
    myPendingSwapTarget: null,
  },
  {
    id: 12,
    status: 'cancelled',
    eventName: 'Cancelled Debate',
    organization: 'Debate Club',
    eventDate: '2026-04-10T00:00:00.000Z',
    eventTime: '14:00',
    location: 'Block 6',
    reward: 'None',
    photographersNeeded: 1,
    defaultDeadline: '2026-04-24T00:00:00.000Z',
    createdAt: '2026-03-28T10:00:00.000Z',
    cancelledAt: '2026-04-05T10:00:00.000Z',
    customerName: 'Dana',
    customerHandle: '@dana',
    assignedPhotographers: [],
    myAssignmentId: null,
    myPendingSwapTarget: null,
  },
]

const sampleAssignments: AssignmentSummary[] = [
  {
    id: 1,
    requestId: 11,
    status: 'assigned',
    requestStatus: 'partially_taken',
    displayStatus: 'partially_taken',
    eventName: 'Tech Hackathon',
    organization: 'ACM',
    eventDate: '2026-04-15T00:00:00.000Z',
    eventTime: '10:00',
    location: 'C2 Atrium',
    reward: 'Pizza',
    effectiveDeadline: '2026-04-29T00:00:00.000Z',
    assignedAt: '2026-04-02T12:00:00.000Z',
    photographersNeeded: 2,
    assignedPhotographers: ['@alikhan'],
    assignedUserIds: ['u1'],
    photographers: [
      { userId: 'u1', displayName: 'Alikhan', handle: '@alikhan', image: null },
    ],
    customerName: 'Timur',
    customerHandle: '@timur_acm',
    pendingSwapTarget: null,
  },
  {
    id: 2,
    requestId: 9,
    status: 'replaced',
    requestStatus: 'taken',
    displayStatus: 'replaced',
    eventName: 'Alumni Gala',
    organization: 'Alumni Office',
    eventDate: '2026-04-05T00:00:00.000Z',
    eventTime: '19:00',
    location: 'Ballroom',
    reward: 'Certificates',
    effectiveDeadline: '2026-04-19T00:00:00.000Z',
    assignedAt: '2026-03-20T12:00:00.000Z',
    photographersNeeded: 1,
    assignedPhotographers: ['@bekzat'],
    assignedUserIds: ['u2'],
    photographers: [
      { userId: 'u2', displayName: 'Bekzat', handle: '@bekzat', image: null },
    ],
    customerName: 'Madina',
    customerHandle: '@madina',
    pendingSwapTarget: null,
  },
]

const sampleCandidates: SwapCandidate[] = [
  {
    id: 'u2',
    displayName: 'Zarina Kim',
    handle: '@zarina_k',
    image: null,
    activeAssignmentCount: 3,
  },
  {
    id: 'u3',
    displayName: 'Bekzat Ali',
    handle: '@bekzat',
    image: null,
    activeAssignmentCount: 0,
  },
  {
    id: 'u1',
    displayName: 'Alikhan Nur',
    handle: '@alikhan',
    image: null,
    activeAssignmentCount: 1,
  },
]

describe('request and assignment filters', () => {
  it('hides cancelled and published requests by default and sorts by eventDate asc', () => {
    const result = filterAndSortRequests(sampleRequests, {
      page: 1,
      limit: 20,
      sortBy: 'eventDate',
      sortOrder: 'asc',
    })
    expect(result.map((r) => r.id)).toEqual([11, 10])
    const defaults: RequestFilters = {
      page: 1,
      limit: 20,
      sortBy: 'eventDate',
      sortOrder: 'asc',
    }
    expect(isRequestFilterActive(normalizeRequestFilters(defaults))).toBe(false)
    expect(DEFAULT_REQUEST_STATUS_FILTER).not.toContain('cancelled')
    expect(DEFAULT_REQUEST_STATUS_FILTER).not.toContain('published')
  })

  it('includes cancelled requests when selected and matches search by #id or photographer handle', () => {
    const byId = filterAndSortRequests(sampleRequests, {
      search: '#12',
      status: ['cancelled'],
      page: 1,
      limit: 20,
      sortBy: 'eventDate',
      sortOrder: 'asc',
    })
    expect(byId.map((r) => r.id)).toEqual([12])

    const byPhotographer = filterAndSortRequests(sampleRequests, {
      search: '@alikhan',
      page: 1,
      limit: 20,
      sortBy: 'eventDate',
      sortOrder: 'asc',
    })
    expect(byPhotographer.map((r) => r.id)).toEqual([11])
  })

  it('derives assignment display status and filters replaced assignments out by default', () => {
    expect(getAssignmentDisplayStatus('replaced', 'taken')).toBe('replaced')
    expect(getAssignmentDisplayStatus('assigned', 'cancelled')).toBe(
      'cancelled'
    )
    expect(getAssignmentDisplayStatus('assigned', 'taken')).toBe('taken')
    expect(DEFAULT_ASSIGNMENT_STATUS_FILTER).not.toContain('replaced')

    const activeOnly = filterAndSortAssignments(sampleAssignments, {
      page: 1,
      limit: 20,
      sortBy: 'eventDate',
      sortOrder: 'asc',
    })
    expect(activeOnly.map((a) => a.id)).toEqual([1])

    const withReplaced = filterAndSortAssignments(sampleAssignments, {
      status: ['partially_taken', 'replaced'],
      page: 1,
      limit: 20,
      sortBy: 'eventDate',
      sortOrder: 'desc',
    })
    expect(withReplaced.map((a) => a.id)).toEqual([1, 2])
    const defaultAssignmentFilters: AssignmentFilters = {
      page: 1,
      limit: 20,
      sortBy: 'eventDate',
      sortOrder: 'asc',
    }
    expect(
      isAssignmentFilterActive(
        normalizeAssignmentFilters(defaultAssignmentFilters)
      )
    ).toBe(false)
  })
  it('formats merged slot counts for pending, partially_taken, and taken statuses', () => {
    expect(formatRequestStatusBadgeLabel('pending', 0, 2)).toBe('0/2 pending')
    expect(formatRequestStatusBadgeLabel('partially_taken', 1, 2)).toBe(
      '1/2 taken'
    )
    expect(formatRequestStatusBadgeLabel('taken', 2, 2)).toBe('2/2 taken')
    expect(formatRequestStatusBadgeLabel('submitted', 1, 1)).toBe('Submitted')
    expect(formatRequestStatusBadgeLabel('taken')).toBe('Taken')
    expect(formatRequestStatusBadgeLabel('partially_taken')).toBe(
      'Partially taken'
    )
  })
})

describe('swap candidate search and sorting', () => {
  it('places already-assigned members at the bottom and supports sorting modes', () => {
    const byNameAsc = filterAndSortSwapCandidates(sampleCandidates, {
      search: '',
      sortBy: 'name-asc',
      assignedUserIds: ['u1'],
    })
    expect(byNameAsc.map((c) => [c.id, c.alreadyAssigned])).toEqual([
      ['u3', false],
      ['u2', false],
      ['u1', true],
    ])

    const byNameDesc = filterAndSortSwapCandidates(sampleCandidates, {
      search: '',
      sortBy: 'name-desc',
    })
    expect(byNameDesc.map((c) => c.id)).toEqual(['u2', 'u3', 'u1'])

    const byFewestActive = filterAndSortSwapCandidates(sampleCandidates, {
      search: '',
      sortBy: 'fewest-active',
    })
    expect(byFewestActive.map((c) => c.id)).toEqual(['u3', 'u1', 'u2'])
  })

  it('matches search by name or handle with or without leading @', () => {
    expect(
      filterAndSortSwapCandidates(sampleCandidates, {
        search: '@zarina',
        sortBy: 'name-asc',
      }).map((c) => c.id)
    ).toEqual(['u2'])

    expect(
      filterAndSortSwapCandidates(sampleCandidates, {
        search: 'bekzat',
        sortBy: 'name-asc',
      }).map((c) => c.id)
    ).toEqual(['u3'])
  })
})
