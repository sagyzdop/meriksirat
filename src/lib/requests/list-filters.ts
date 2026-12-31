import {
  DEFAULT_MY_REQUEST_STATUS_FILTER,
  DEFAULT_REQUEST_STATUS_FILTER,
  PHOTO_REQUEST_STATUSES,
  type MyRequestDisplayStatus,
  type PhotoRequestStatus,
} from './status'
import type {
  MyRequestFilters,
  MyRequestSummary,
  RequestFilters,
  RequestSummary,
  SwapCandidate,
  SwapCandidateSort,
} from './types'

const END_OF_DAY_MS = 86_399_999

export function normalizeRequestFilters<
  T extends { status?: readonly PhotoRequestStatus[] },
>(filters: T): T {
  if (filters.status && filters.status.length > 0) return filters
  return { ...filters, status: [...DEFAULT_REQUEST_STATUS_FILTER] }
}

export function normalizeMyRequestFilters<
  T extends { status?: readonly MyRequestDisplayStatus[] },
>(filters: T): T {
  if (filters.status && filters.status.length > 0) return filters
  return { ...filters, status: [...DEFAULT_MY_REQUEST_STATUS_FILTER] }
}

function statusesDifferFromDefault(
  statuses: readonly string[] | undefined,
  defaults: readonly string[]
): boolean {
  const list = statuses ?? []
  if (list.length === 0) return false
  return (
    list.length !== defaults.length ||
    list.some((status) => !defaults.includes(status))
  )
}

export function isRequestFilterActive(filters: RequestFilters): boolean {
  return (
    !!filters.search?.trim() ||
    statusesDifferFromDefault(filters.status, DEFAULT_REQUEST_STATUS_FILTER) ||
    !!filters.startDate ||
    !!filters.endDate
  )
}

export function isMyRequestFilterActive(filters: MyRequestFilters): boolean {
  return (
    !!filters.search?.trim() ||
    statusesDifferFromDefault(
      filters.status,
      DEFAULT_MY_REQUEST_STATUS_FILTER
    ) ||
    !!filters.startDate ||
    !!filters.endDate
  )
}

function matchesDateRange(
  isoDate: string,
  startDate?: string,
  endDate?: string
): boolean {
  const time = Date.parse(isoDate)
  if (Number.isNaN(time)) return true
  if (startDate) {
    const startMs = Date.parse(startDate)
    if (!Number.isNaN(startMs) && time < startMs) return false
  }
  if (endDate) {
    const endMs = Date.parse(endDate)
    if (!Number.isNaN(endMs) && time > endMs + END_OF_DAY_MS) return false
  }
  return true
}

function normalizeQuery(search?: string): string {
  return (search ?? '').trim().toLowerCase()
}

function matchesRequestSearch(item: RequestSummary, query: string): boolean {
  if (!query) return true
  const strippedId = query.startsWith('#') ? query.slice(1) : query
  if (strippedId && String(item.id) === strippedId) return true

  const haystack = [
    `#${item.id}`,
    item.eventName,
    item.organization,
    item.location,
    item.reward,
    item.customerName,
    item.customerHandle,
    ...item.photographers.flatMap((p) => [p.displayName, p.handle]),
  ]
    .join(' ')
    .toLowerCase()

  return haystack.includes(query)
}

function matchesMyRequestSearch(
  item: MyRequestSummary,
  query: string
): boolean {
  if (!query) return true
  const strippedId = query.startsWith('#') ? query.slice(1) : query
  if (strippedId && String(item.requestId) === strippedId) return true

  const haystack = [
    `#${item.requestId}`,
    item.eventName,
    item.organization,
    item.location,
    item.reward,
    item.customerName,
    item.customerHandle,
    ...item.photographerHandles,
  ]
    .join(' ')
    .toLowerCase()

  return haystack.includes(query)
}

export function filterAndSortRequests(
  items: readonly RequestSummary[],
  filters: RequestFilters
): RequestSummary[] {
  const normalized = normalizeRequestFilters(filters)
  const allowedStatuses = new Set(normalized.status ?? [])
  const query = normalizeQuery(normalized.search)

  const filtered = items.filter((item) => {
    if (allowedStatuses.size > 0 && !allowedStatuses.has(item.status)) {
      return false
    }
    if (
      !matchesDateRange(
        item.eventDate,
        normalized.startDate,
        normalized.endDate
      )
    ) {
      return false
    }
    return matchesRequestSearch(item, query)
  })

  const dir = normalized.sortOrder === 'desc' ? -1 : 1
  return [...filtered].sort((a, b) => {
    let cmp = 0
    switch (normalized.sortBy) {
      case 'defaultDeadline':
        cmp = Date.parse(a.defaultDeadline) - Date.parse(b.defaultDeadline)
        break
      case 'createdAt':
        cmp = Date.parse(a.createdAt) - Date.parse(b.createdAt)
        break
      case 'status':
        cmp =
          PHOTO_REQUEST_STATUSES.indexOf(a.status) -
          PHOTO_REQUEST_STATUSES.indexOf(b.status)
        break
      default:
        cmp = Date.parse(a.eventDate) - Date.parse(b.eventDate)
        break
    }
    if (cmp !== 0) return cmp * dir
    return (a.id - b.id) * dir
  })
}

export function filterAndSortMyRequests(
  items: readonly MyRequestSummary[],
  filters: MyRequestFilters
): MyRequestSummary[] {
  const normalized = normalizeMyRequestFilters(filters)
  const allowedStatuses = new Set(normalized.status ?? [])
  const query = normalizeQuery(normalized.search)

  const filtered = items.filter((item) => {
    if (allowedStatuses.size > 0 && !allowedStatuses.has(item.displayStatus)) {
      return false
    }
    if (
      !matchesDateRange(
        item.eventDate,
        normalized.startDate,
        normalized.endDate
      )
    ) {
      return false
    }
    return matchesMyRequestSearch(item, query)
  })

  const dir = normalized.sortOrder === 'desc' ? -1 : 1
  return [...filtered].sort((a, b) => {
    let cmp = 0
    switch (normalized.sortBy) {
      case 'effectiveDeadline':
        cmp = Date.parse(a.effectiveDeadline) - Date.parse(b.effectiveDeadline)
        break
      case 'assignedAt':
        cmp = Date.parse(a.assignedAt) - Date.parse(b.assignedAt)
        break
      default:
        cmp = Date.parse(a.eventDate) - Date.parse(b.eventDate)
        break
    }
    if (cmp !== 0) return cmp * dir
    return (a.id - b.id) * dir
  })
}

export interface FilteredSwapCandidate extends SwapCandidate {
  alreadyOnRequest: boolean
}

export function filterAndSortSwapCandidates(
  candidates: readonly SwapCandidate[],
  options: {
    search: string
    sortBy: SwapCandidateSort
    photographerUserIds?: readonly string[]
  }
): FilteredSwapCandidate[] {
  const query = options.search.trim().toLowerCase()
  const queryNoAt = query.replace(/^@+/, '')
  const photographerSet = new Set(options.photographerUserIds ?? [])

  const matched = candidates
    .filter((candidate) => {
      if (!query) return true
      const name = candidate.displayName.toLowerCase()
      const handle = candidate.handle.toLowerCase()
      const handleNoAt = handle.replace(/^@+/, '')
      return (
        name.includes(query) ||
        handle.includes(query) ||
        (queryNoAt.length > 0 && handleNoAt.includes(queryNoAt))
      )
    })
    .map((candidate) => ({
      ...candidate,
      alreadyOnRequest: photographerSet.has(candidate.id),
    }))

  return matched.sort((a, b) => {
    if (a.alreadyOnRequest !== b.alreadyOnRequest) {
      return a.alreadyOnRequest ? 1 : -1
    }

    switch (options.sortBy) {
      case 'name-desc':
        return b.displayName.localeCompare(a.displayName, undefined, {
          sensitivity: 'base',
        })
      case 'handle-asc':
        return a.handle
          .replace(/^@+/, '')
          .localeCompare(b.handle.replace(/^@+/, ''), undefined, {
            sensitivity: 'base',
          })
      case 'fewest-active': {
        const diff = a.activeRequestCount - b.activeRequestCount
        if (diff !== 0) return diff
        return a.displayName.localeCompare(b.displayName, undefined, {
          sensitivity: 'base',
        })
      }
      default:
        return a.displayName.localeCompare(b.displayName, undefined, {
          sensitivity: 'base',
        })
    }
  })
}
