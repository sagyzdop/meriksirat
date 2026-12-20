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

  return (
    <>
      {canViewMemberStats && (
        <SemesterSummary
          userId={userId}
          onRangeChange={(filter) => {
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
        albums={albums}
        pagination={pagination}
        filters={filters}
        isLoading={isLoading}
        selectionResetToken={resetToken}
        onBulkAction={onBulkAction}
        onFiltersChange={handleFiltersChange}
      />
      {dialogs}
    </>
  )
}

function SemesterSummary({
  userId,
  onRangeChange,
}: {
  userId: string
  onRangeChange: (f: AlbumStatsFilter) => void
}) {
  const [filter, setFilter] = React.useState<AlbumStatsFilter>(() => ({
    ...initialAlbumStatsFilter(),
    status: 'All',
  }))
  const { data, valid, isFetching, error } = useMemberAlbumStats(filter, userId)
  const label =
    filter.semester === 'Custom'
      ? 'Selected range'
      : filter.semester + ' ' + filter.year
  const count = data?.rows[0]?.albumCount ?? 0
  const minimum = data?.minimum ?? 0
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-4 rounded-xl border bg-card p-4">
      <SemesterPicker
        filter={filter}
        onChange={(next) => {
          setFilter(next)
          onRangeChange(next)
        }}
      />
      {!valid ? (
        'Choose a valid date range'
      ) : error ? (
        'Failed to load semester statistics'
      ) : isFetching ? (
        'Loading statistics…'
      ) : data ? (
        <div>
          <p className="text-xs text-muted-foreground">
            {label} · counting albums
          </p>
          <p className="text-2xl font-semibold tabular-nums">
            {count}
            {albumMinimumApplies(filter, minimum) ? (
              <span className="text-base font-normal text-muted-foreground">
                {' '}
                / {minimum}
              </span>
            ) : null}
          </p>
        </div>
      ) : null}
    </div>
  )
}
