import { describe, expect, it } from 'vitest'
import {
  filterAndSortMyRequests,
  filterAndSortRequests,
  filterAndSortSwapCandidates,
  isMyRequestFilterActive,
  isRequestFilterActive,
  normalizeMyRequestFilters,
  normalizeRequestFilters,
} from '@/lib/requests/list-filters'
import {
  DEFAULT_MY_REQUEST_STATUS_FILTER,
  DEFAULT_REQUEST_STATUS_FILTER,
  getMyRequestDisplayStatus,
} from '@/lib/requests/status'
import { formatRequestStatusBadgeLabel } from '@/components/shared/request-status-badge'
import type {
  MyRequestFilters,
  MyRequestSummary,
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
    completedAt: null,
    completedByName: null,
    countsTowardSemesterTotal: false,
    hasApprovedAlbum: false,
    rejectedAt: null,
    rejectedByName: null,
    rejectionReason: null,
    cancelledAt: null,
    customerName: 'Aida',
    customerHandle: '@aida_nu',
    photographers: [],
    mySlotId: null,
    myPendingSwapTarget: null,
  },
  {
    id: 11,
    status: 'pending',
    eventName: 'Tech Hackathon',
    organization: 'ACM',
    eventDate: '2026-04-15T00:00:00.000Z',
    eventTime: '10:00',
    location: 'C2 Atrium',
    reward: 'Pizza',
    photographersNeeded: 2,
    defaultDeadline: '2026-04-29T00:00:00.000Z',
    createdAt: '2026-04-02T10:00:00.000Z',
    completedAt: null,
    completedByName: null,
    countsTowardSemesterTotal: false,
    hasApprovedAlbum: false,
    rejectedAt: null,
    rejectedByName: null,
    rejectionReason: null,
    cancelledAt: null,
    customerName: 'Timur',
    customerHandle: '@timur_acm',
    photographers: [
      { userId: 'u1', displayName: 'Alikhan', handle: '@alikhan', image: null },
    ],
    mySlotId: 5,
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
    completedAt: null,
    completedByName: null,
    countsTowardSemesterTotal: false,
    hasApprovedAlbum: false,
    rejectedAt: null,
    rejectedByName: null,
    rejectionReason: null,
    cancelledAt: '2026-04-05T10:00:00.000Z',
    customerName: 'Dana',
    customerHandle: '@dana',
    photographers: [],
    mySlotId: null,
    myPendingSwapTarget: null,
  },
  {
    id: 13,
    status: 'completed',
    eventName: 'Completed Showcase',
    organization: 'Art Club',
    eventDate: '2026-04-08T00:00:00.000Z',
    eventTime: '16:00',
    location: 'Atrium',
    reward: 'None',
    photographersNeeded: 1,
    defaultDeadline: '2026-04-22T00:00:00.000Z',
    createdAt: '2026-03-25T10:00:00.000Z',
    completedAt: '2026-04-12T10:00:00.000Z',
    completedByName: 'Admin',
    countsTowardSemesterTotal: false,
    hasApprovedAlbum: false,
    rejectedAt: null,
    rejectedByName: null,
    rejectionReason: null,
    cancelledAt: null,
    customerName: 'Nurlan',
    customerHandle: '@nurlan',
    photographers: [
      { userId: 'u1', displayName: 'Alikhan', handle: '@alikhan', image: null },
    ],
    mySlotId: 6,
    myPendingSwapTarget: null,
  },
]

const sampleMyRequests: MyRequestSummary[] = [
  {
    id: 1,
    requestId: 11,
    status: 'assigned',
    requestStatus: 'pending',
    displayStatus: 'pending',
    eventName: 'Tech Hackathon',
    organization: 'ACM',
    eventDate: '2026-04-15T00:00:00.000Z',
    eventTime: '10:00',
    location: 'C2 Atrium',
    reward: 'Pizza',
    effectiveDeadline: '2026-04-29T00:00:00.000Z',
    assignedAt: '2026-04-02T12:00:00.000Z',
    photographersNeeded: 2,
    photographerHandles: ['@alikhan'],
    photographerUserIds: ['u1'],
    photographers: [
      { userId: 'u1', displayName: 'Alikhan', handle: '@alikhan', image: null },
    ],
    customerName: 'Timur',
    customerHandle: '@timur_acm',
    rejectionReason: null,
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
    photographerHandles: ['@bekzat'],
    photographerUserIds: ['u2'],
    photographers: [
      { userId: 'u2', displayName: 'Bekzat', handle: '@bekzat', image: null },
    ],
    customerName: 'Madina',
    customerHandle: '@madina',
    rejectionReason: null,
    pendingSwapTarget: null,
  },
]

const sampleCandidates: SwapCandidate[] = [
  {
    id: 'u2',
    displayName: 'Zarina Kim',
    handle: '@zarina_k',
    image: null,
    activeRequestCount: 3,
  },
  {
    id: 'u3',
    displayName: 'Bekzat Ali',
    handle: '@bekzat',
    image: null,
    activeRequestCount: 0,
  },
  {
    id: 'u1',
    displayName: 'Alikhan Nur',
    handle: '@alikhan',
    image: null,
    activeRequestCount: 1,
  },
]

describe('request and my-requests filters', () => {
  it('hides closed requests by default and sorts by eventDate asc', () => {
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
    expect(DEFAULT_REQUEST_STATUS_FILTER).toEqual(['pending', 'taken'])
  })

  it('includes closed requests when selected and matches search by #id or photographer handle', () => {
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

  it('derives my-request display status and filters replaced slots out by default', () => {
    expect(getMyRequestDisplayStatus('replaced', 'taken')).toBe('replaced')
    expect(getMyRequestDisplayStatus('assigned', 'cancelled')).toBe('cancelled')
    expect(getMyRequestDisplayStatus('cancelled', 'rejected')).toBe('rejected')
    expect(getMyRequestDisplayStatus('assigned', 'taken')).toBe('taken')
    expect(DEFAULT_MY_REQUEST_STATUS_FILTER).toEqual(['pending', 'taken'])

    const activeOnly = filterAndSortMyRequests(sampleMyRequests, {
      page: 1,
      limit: 20,
      sortBy: 'eventDate',
      sortOrder: 'asc',
    })
    expect(activeOnly.map((a) => a.id)).toEqual([1])

    const withReplaced = filterAndSortMyRequests(sampleMyRequests, {
      status: ['pending', 'replaced'],
      page: 1,
      limit: 20,
      sortBy: 'eventDate',
      sortOrder: 'desc',
    })
    expect(withReplaced.map((a) => a.id)).toEqual([1, 2])
    const defaultMyFilters: MyRequestFilters = {
      page: 1,
      limit: 20,
      sortBy: 'eventDate',
      sortOrder: 'asc',
    }
    expect(
      isMyRequestFilterActive(normalizeMyRequestFilters(defaultMyFilters))
    ).toBe(false)
  })

  it('formats merged slot counts for pending and taken statuses', () => {
    expect(formatRequestStatusBadgeLabel('pending', 0, 2)).toBe('0/2 pending')
    expect(formatRequestStatusBadgeLabel('pending', 1, 2)).toBe('1/2 pending')
    expect(formatRequestStatusBadgeLabel('taken', 2, 2)).toBe('2/2 taken')
    expect(formatRequestStatusBadgeLabel('completed', 2, 2)).toBe('Completed')
    expect(formatRequestStatusBadgeLabel('rejected', 0, 2)).toBe('Rejected')
    expect(formatRequestStatusBadgeLabel('taken')).toBe('Taken')
    expect(formatRequestStatusBadgeLabel('pending')).toBe('Pending')
  })
})

describe('swap candidate search and sorting', () => {
  it('places members already on the request at the bottom and supports sorting modes', () => {
    const byNameAsc = filterAndSortSwapCandidates(sampleCandidates, {
      search: '',
      sortBy: 'name-asc',
      photographerUserIds: ['u1'],
    })
    expect(byNameAsc.map((c) => [c.id, c.alreadyOnRequest])).toEqual([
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
