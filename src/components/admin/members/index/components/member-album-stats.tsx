import { useId, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { UserAvatar } from '@/components/shared/user-avatar'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  albumMinimumApplies,
  albumStatsRange,
  filterBelowMinimum,
  initialAlbumStatsFilter,
  memberAlbumStatsCsv,
  MEMBER_STATUSES,
} from '@/lib/admin/album-stats'
import type { AlbumStatsFilter } from '@/lib/admin/album-stats'
import { getMemberAlbumStatsFn } from '@/lib/admin/album-stats-functions'
import { errorMessage } from '@/lib/utils'
import { StatusBadge } from '@/components/admin/members/components/user-badges'

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Almaty',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

export function SemesterPicker({
  filter,
  onChange,
  custom = true,
  rangeErrorId,
}: {
  filter: AlbumStatsFilter
  onChange: (filter: AlbumStatsFilter) => void
  custom?: boolean
  rangeErrorId?: string
}) {
  const id = useId()
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-semester`}>Semester</Label>
        <Select
          value={filter.semester}
          onValueChange={(value) =>
            onChange({
              ...filter,
              semester: value as AlbumStatsFilter['semester'],
            })
          }
        >
          <SelectTrigger id={`${id}-semester`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {['Spring', 'Summer', 'Fall', ...(custom ? ['Custom'] : [])].map(
              (value) => (
                <SelectItem key={value} value={value}>
                  {value}
                </SelectItem>
              )
            )}
          </SelectContent>
        </Select>
      </div>
      {filter.semester === 'Custom' ? (
        <>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-from`}>From</Label>
            <Input
              id={`${id}-from`}
              type="date"
              value={filter.from ?? ''}
              onChange={(e) =>
                onChange({ ...filter, from: e.target.value || undefined })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-through`}>Through</Label>
            <Input
              id={`${id}-through`}
              aria-invalid={rangeErrorId ? true : undefined}
              aria-describedby={rangeErrorId}
              type="date"
              value={filter.through ?? ''}
              onChange={(e) =>
                onChange({ ...filter, through: e.target.value || undefined })
              }
            />
          </div>
        </>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-year`}>Year</Label>
          <Input
            id={`${id}-year`}
            type="number"
            className="w-24"
            min={1000}
            max={9998}
            value={filter.year || ''}
            onChange={(e) =>
              onChange({ ...filter, year: Number(e.target.value) })
            }
          />
        </div>
      )}
    </div>
  )
}

export function useMemberAlbumStats(
  filter: AlbumStatsFilter,
  memberId?: string
) {
  let valid = true
  try {
    albumStatsRange(filter)
  } catch {
    valid = false
  }
  const query = useQuery({
    queryKey: ['member-album-stats', filter, memberId],
    queryFn: () => getMemberAlbumStatsFn({ data: { ...filter, memberId } }),
    enabled: valid,
  })
  return { ...query, valid }
}

export function MemberAlbumStats({
  canViewMembers,
}: {
  canViewMembers: boolean
}) {
  const [filter, setFilter] = useState(() => initialAlbumStatsFilter())
  const [belowMinimum, setBelowMinimum] = useState(false)
  const { data, error, isFetching, valid, refetch } =
    useMemberAlbumStats(filter)
  const minimum = data?.minimum ?? 0
  const minimumApplies = albumMinimumApplies(filter, minimum)
  const allRows = data?.rows ?? []
  const rows = filterBelowMinimum(allRows, filter, minimum, belowMinimum)
  const showStatus = filter.status === 'All'
  const updateFilter = (next: AlbumStatsFilter) => {
    setFilter(next)
    setBelowMinimum(false)
  }
  const download = () => {
    const href = URL.createObjectURL(
      new Blob([memberAlbumStatsCsv(rows, minimumApplies ? minimum : null)], {
        type: 'text/csv;charset=utf-8',
      })
    )
    const link = document.createElement('a')
    link.href = href
    link.download = 'member-album-stats.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(href), 1000)
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <SemesterPicker filter={filter} onChange={updateFilter} />
          <div className="space-y-1.5">
            <Label htmlFor="album-member-status">Member status</Label>
            <Select
              value={filter.status}
              onValueChange={(value) =>
                updateFilter({
                  ...filter,
                  status: value as AlbumStatsFilter['status'],
                })
              }
            >
              <SelectTrigger id="album-member-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MEMBER_STATUSES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {value}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {minimumApplies && (
            <div className="flex h-9 items-center gap-2">
              <Checkbox
                id="below-minimum"
                checked={belowMinimum}
                disabled={isFetching}
                onCheckedChange={(checked) => setBelowMinimum(checked === true)}
              />
              <Label htmlFor="below-minimum">Below minimum</Label>
            </div>
          )}
        </div>
        <Button
          variant="outline"
          disabled={!data || isFetching || !valid}
          onClick={download}
        >
          <Download className="size-4" /> Export CSV
        </Button>
      </div>
      {!valid ? (
        <p
          role="status"
          className="py-8 text-center text-sm text-muted-foreground"
        >
          Choose a valid date range.
        </p>
      ) : error ? (
        <div
          role="alert"
          className="flex items-center gap-3 text-sm text-destructive"
        >
          {errorMessage(error, 'Failed to load album statistics')}{' '}
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      ) : isFetching ? (
        <p
          role="status"
          className="py-8 text-center text-sm text-muted-foreground"
        >
          Loading album statistics…
        </p>
      ) : data ? (
        <div className="min-w-0 rounded-md border">
          <Table className="table-fixed sm:table-auto">
            <TableHeader>
              <TableRow>
                <TableHead className="w-1/2 sm:w-auto">Member</TableHead>
                {showStatus && (
                  <TableHead className="hidden md:table-cell">Status</TableHead>
                )}
                <TableHead className="w-[18%] whitespace-normal text-right sm:w-auto">
                  Albums
                </TableHead>
                <TableHead className="w-[32%] whitespace-normal sm:w-auto">
                  Last counted
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="whitespace-normal">
                    <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                      <UserAvatar
                        name={row.name}
                        className="hidden size-8 shrink-0 sm:block"
                      />
                      <div className="flex min-w-0 flex-col gap-0.5 [overflow-wrap:anywhere]">
                        {canViewMembers ? (
                          <Link
                            className="font-medium hover:underline"
                            to="/admin/members/$userId"
                            params={{ userId: row.id }}
                          >
                            {row.name}
                          </Link>
                        ) : (
                          <span className="font-medium">{row.name}</span>
                        )}
                        <span className="text-xs text-muted-foreground sm:text-sm">
                          {row.email}
                        </span>
                        {showStatus && (
                          <span className="md:hidden">
                            <StatusBadge status={row.status} />
                          </span>
                        )}
                      </div>
                    </div>
                  </TableCell>
                  {showStatus && (
                    <TableCell className="hidden md:table-cell">
                      <StatusBadge status={row.status} />
                    </TableCell>
                  )}
                  <TableCell
                    className="whitespace-normal text-right tabular-nums [overflow-wrap:anywhere]"
                    title={
                      minimumApplies
                        ? `${row.albumCount} of ${minimum} required albums`
                        : undefined
                    }
                  >
                    {row.albumCount}
                    {minimumApplies ? ` / ${minimum}` : ''}
                  </TableCell>
                  <TableCell className="whitespace-normal text-sm text-muted-foreground">
                    {row.lastEventDate
                      ? dateFormatter.format(new Date(row.lastEventDate))
                      : '—'}
                  </TableCell>
                </TableRow>
              ))}
              {!rows.length && (
                <TableRow>
                  <TableCell
                    colSpan={showStatus ? 4 : 3}
                    className="h-24 text-center text-muted-foreground"
                  >
                    No matching members
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      ) : null}
    </section>
  )
}
