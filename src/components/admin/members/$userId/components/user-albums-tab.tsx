import {
  SemesterPicker,
  useMemberAlbumStats,
} from '@/components/admin/members/index/components/member-album-stats'
import {
  initialAlbumStatsFilter,
  albumMinimumApplies,
  albumStatsRange,
} from '@/lib/admin/album-stats'
import type { AlbumStatsFilter } from '@/lib/admin/album-stats'
import { toCalendarDateTime } from '@/lib/club-time'
import { SEMESTERS, semesterRange } from '@/lib/semesters'
import * as React from 'react'
import { useNavigate } from '@tanstack/react-router'
import { AlbumDataTable } from '@/components/admin/albums/components/album-data-table'
import { useAlbumBulkActions } from '@/components/admin/albums/components/use-album-bulk-actions'
import type { AlbumTableFilters } from '@/components/admin/albums/components/album-table-types'
import type { AdminUserAlbum } from '@/lib/admin/dashboard-types'
import type { PaginationMeta } from '@/lib/pagination'

export interface AlbumSearch {
  albumSearch?: string
  albumStatus?: AlbumTableFilters['status']
  albumReview?: AlbumTableFilters['review']
  albumStorage?: AlbumTableFilters['storage']
  albumStartDate?: string
  albumEndDate?: string
  albumPage: number
  albumLimit: number
  albumSortBy: AlbumTableFilters['sortBy']
  albumSortOrder: 'asc' | 'desc'
}

interface UserAlbumsTabProps {
  userId: string
  canViewMemberStats?: boolean
  albums: AdminUserAlbum[]
  pagination: PaginationMeta
  search: AlbumSearch
  isLoading?: boolean
}

const keyMap = {
  search: 'albumSearch',
  status: 'albumStatus',
  review: 'albumReview',
  storage: 'albumStorage',
  startDate: 'albumStartDate',
  endDate: 'albumEndDate',
  page: 'albumPage',
  limit: 'albumLimit',
  sortBy: 'albumSortBy',
  sortOrder: 'albumSortOrder',
} as const

export function UserAlbumsTab({
  userId,
  canViewMemberStats = false,
  albums,
  pagination,
  search,
  isLoading = false,
}: UserAlbumsTabProps) {
  const navigate = useNavigate()
  const { onBulkAction, dialogs, resetToken } = useAlbumBulkActions()

  const filters = React.useMemo<AlbumTableFilters>(
    () => ({
      search: search.albumSearch,
      status: search.albumStatus,
      review: search.albumReview,
      storage: search.albumStorage,
      startDate: search.albumStartDate,
      endDate: search.albumEndDate,
      page: search.albumPage,
      limit: search.albumLimit,
      sortBy: search.albumSortBy,
      sortOrder: search.albumSortOrder,
    }),
    [search]
  )

  const handleFiltersChange = React.useCallback(
    (patch: Partial<AlbumTableFilters>) => {
      const mapped: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(patch)) {
        mapped[keyMap[key as keyof typeof keyMap]] = value
      }
      navigate({ to: '.', search: { ...search, ...mapped } as never })
    },
    [search, navigate]
  )

  const initializedUser = React.useRef<string | null>(null)
  const initializingRange =
    canViewMemberStats &&
    initializedUser.current !== userId &&
    !search.albumStartDate &&
    !search.albumEndDate
  React.useEffect(() => {
    if (!canViewMemberStats || initializedUser.current === userId) return
    initializedUser.current = userId
    if (!search.albumStartDate && !search.albumEndDate) {
      const range = albumStatsRange(initialAlbumStatsFilter())
      handleFiltersChange({
        startDate: toCalendarDateTime(range.start).slice(0, 10),
        endDate: toCalendarDateTime(new Date(range.end.getTime() - 1)).slice(
          0,
          10
        ),
        page: 1,
      })
    }
  }, [
    canViewMemberStats,
    userId,
    search.albumStartDate,
    search.albumEndDate,
    handleFiltersChange,
  ])

  return (
    <>
      {canViewMemberStats && (
        <SemesterSummary
          userId={userId}
          startDate={search.albumStartDate}
          endDate={search.albumEndDate}
          onRangeChange={(filter) => {
            if (filter.semester === 'Custom') {
              if (filter.from && filter.through && filter.from > filter.through)
                return
              handleFiltersChange({
                startDate: filter.from,
                endDate: filter.through,
                page: 1,
              })
              return
            }
            try {
              const range = albumStatsRange(filter)
              handleFiltersChange({
                startDate: toCalendarDateTime(range.start).slice(0, 10),
                endDate: toCalendarDateTime(
                  new Date(range.end.getTime() - 1)
                ).slice(0, 10),
                page: 1,
              })
            } catch {
              /* do not clear an existing range until the new selection is valid */
            }
          }}
        />
      )}
      <AlbumDataTable
        authorUserId={userId}
        hideDateFilter={canViewMemberStats}
        albums={albums}
        pagination={pagination}
        filters={filters}
        isLoading={isLoading || initializingRange}
        selectionResetToken={resetToken}
        onBulkAction={onBulkAction}
        onFiltersChange={handleFiltersChange}
      />
      {dialogs}
    </>
  )
}

function filterFromRange(
  startDate?: string,
  endDate?: string
): AlbumStatsFilter {
  const current = initialAlbumStatsFilter()
  if (startDate && endDate) {
    const year = Number(startDate.slice(0, 4))
    if (Number.isInteger(year) && year >= 1000 && year <= 9998) {
      for (const semester of SEMESTERS) {
        const range = semesterRange(year, semester)
        if (
          toCalendarDateTime(range.start).slice(0, 10) === startDate &&
          toCalendarDateTime(new Date(range.end.getTime() - 1)).slice(0, 10) ===
            endDate
        ) {
          return { semester, year, status: 'All' }
        }
      }
    }
  }
  return {
    ...current,
    semester: 'Custom',
    from: startDate,
    through: endDate,
    status: 'All',
  }
}

function SemesterSummary({
  userId,
  startDate,
  endDate,
  onRangeChange,
}: {
  userId: string
  startDate?: string
  endDate?: string
  onRangeChange: (f: AlbumStatsFilter) => void
}) {
  const [filter, setFilter] = React.useState<AlbumStatsFilter>(() =>
    filterFromRange(startDate, endDate)
  )
  React.useEffect(() => {
    setFilter(filterFromRange(startDate, endDate))
  }, [startDate, endDate, userId])
  const { data, valid, isFetching, error } = useMemberAlbumStats(filter, userId)
  const memberStats = data?.rows.find((row) => row.id === userId)
  const minimum = data?.minimum ?? 0
  const rangeErrorId = React.useId()
  const reversedRange =
    filter.semester === 'Custom' &&
    Boolean(filter.from && filter.through && filter.from > filter.through)
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <SemesterPicker
        filter={filter}
        rangeErrorId={reversedRange ? rangeErrorId : undefined}
        onChange={(next) => {
          if (filter.semester !== 'Custom' && next.semester === 'Custom') {
            setFilter({ ...next, from: startDate, through: endDate })
            return
          }
          setFilter(next)
          onRangeChange(next)
        }}
      />
      <p
        id={rangeErrorId}
        className={
          reversedRange
            ? 'text-sm text-destructive'
            : 'text-sm text-muted-foreground'
        }
        aria-live="polite"
      >
        {reversedRange ? (
          'Through must be on or after From. The album list still uses the last applied dates.'
        ) : !valid ? (
          filter.semester === 'Custom' && !filter.from && !filter.through ? (
            'Showing all dates'
          ) : (
            'Choose both dates to see the album count'
          )
        ) : error ? (
          'Failed to load semester statistics'
        ) : isFetching ? (
          'Loading statistics…'
        ) : memberStats ? (
          <>
            <span className="text-foreground font-medium tabular-nums">
              {memberStats.albumCount}
              {albumMinimumApplies(filter, minimum) ? ` / ${minimum}` : ''}
            </span>{' '}
            {memberStats.albumCount === 1 &&
            !albumMinimumApplies(filter, minimum)
              ? 'counted album'
              : 'counted albums'}
          </>
        ) : data ? (
          'Member statistics unavailable'
        ) : null}
      </p>
    </div>
  )
}
