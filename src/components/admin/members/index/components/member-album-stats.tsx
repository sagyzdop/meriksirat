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
}: {
  filter: AlbumStatsFilter
  onChange: (filter: AlbumStatsFilter) => void
  custom?: boolean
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
  const totalCredits = allRows.reduce((sum, row) => sum + row.albumCount, 0)
  const met = allRows.filter((row) => row.albumCount >= minimum).length
  const range = valid ? albumStatsRange(filter) : null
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
          <div className="flex h-9 items-center gap-2">
            <Checkbox
              id="below-minimum"
              checked={belowMinimum && minimumApplies}
              disabled={!minimumApplies || isFetching}
              onCheckedChange={(checked) => setBelowMinimum(checked === true)}
            />
            <Label htmlFor="below-minimum">Below minimum</Label>
          </div>
        </div>
        <Button
          variant="outline"
          disabled={!data || isFetching || !valid}
          onClick={download}
        >
          <Download className="size-4" /> Export CSV
        </Button>
      </div>
      {range && (
        <p className="text-sm text-muted-foreground">
          {dateFormatter.format(range.start)} –{' '}
          {dateFormatter.format(new Date(range.end.getTime() - 1))} · Almaty
          time
          {minimumApplies
            ? ` · Minimum: ${minimum} albums per member`
            : ' · No minimum for this range'}
        </p>
      )}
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
        <>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span>
              {rows.length} of {allRows.length} members
            </span>
            <span>{totalCredits} counting album credits</span>
            {minimumApplies && (
              <span>
                {met} of {allRows.length} met minimum
              </span>
            )}
          </div>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-48">Member</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Counting albums</TableHead>
                  <TableHead>Last event date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <UserAvatar name={row.name} className="size-8" />
                        <div className="flex flex-col">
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
                          <span className="text-sm text-muted-foreground">
                            {row.email}
                          </span>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={row.status} />
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {row.albumCount}
                      {minimumApplies ? ` / ${minimum}` : ''}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {row.lastEventDate
                        ? dateFormatter.format(new Date(row.lastEventDate))
                        : '—'}
                    </TableCell>
                  </TableRow>
                ))}
                {!rows.length && (
                  <TableRow>
                    <TableCell
                      colSpan={4}
                      className="h-24 text-center text-muted-foreground"
                    >
                      No matching members
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </>
      ) : null}
    </section>
  )
}
