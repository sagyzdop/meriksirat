import { useId, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Download, Images } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
import { cn, errorMessage } from '@/lib/utils'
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
  const selectClass =
    'border-input bg-background h-9 w-full rounded-md border px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring'
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-semester`}>Semester</Label>
        <select
          id={`${id}-semester`}
          className={selectClass}
          value={filter.semester}
          onChange={(e) =>
            onChange({
              ...filter,
              semester: e.target.value as AlbumStatsFilter['semester'],
            })
          }
        >
          {['Spring', 'Summer', 'Fall', ...(custom ? ['Custom'] : [])].map(
            (value) => (
              <option key={value}>{value}</option>
            )
          )}
        </select>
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

function SummaryMetric({
  label,
  value,
  detail,
}: {
  label: string
  value: number | string
  detail?: string
}) {
  return (
    <div className="min-w-0 space-y-1 p-4 sm:p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-3xl font-semibold tracking-tight tabular-nums">
        {value}
      </p>
      {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
    </div>
  )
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">
            Semester album activity
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Counting album credits by member, including co-authors.
          </p>
        </div>
        <Button
          variant="outline"
          disabled={!data || isFetching || !valid}
          onClick={download}
        >
          <Download /> Export CSV
        </Button>
      </div>
      <div className="space-y-4 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-end gap-3">
          <SemesterPicker filter={filter} onChange={updateFilter} />
          <div className="space-y-1.5">
            <Label htmlFor="album-member-status">Member status</Label>
            <select
              id="album-member-status"
              className="border-input bg-background h-9 rounded-md border px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
              value={filter.status}
              onChange={(e) =>
                updateFilter({
                  ...filter,
                  status: e.target.value as AlbumStatsFilter['status'],
                })
              }
            >
              {MEMBER_STATUSES.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </div>
          <label
            className={cn(
              'flex h-9 cursor-pointer items-center gap-2 rounded-md border bg-background px-3 text-sm',
              (!minimumApplies || isFetching) && 'opacity-50'
            )}
          >
            <input
              type="checkbox"
              className="size-4 accent-primary focus-visible:outline-2 focus-visible:outline-ring"
              checked={belowMinimum && minimumApplies}
              disabled={!minimumApplies || isFetching}
              onChange={(e) => setBelowMinimum(e.target.checked)}
            />
            Below minimum
          </label>
        </div>
        {range && (
          <div className="flex flex-wrap justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
            <span>
              {dateFormatter.format(range.start)} –{' '}
              {dateFormatter.format(new Date(range.end.getTime() - 1))} · Almaty
              time
            </span>
            <span>
              {minimumApplies
                ? `Semester target: ${minimum} albums/member`
                : 'No minimum applies to this date range'}
            </span>
          </div>
        )}
      </div>
      {!valid ? (
        <p
          role="status"
          className="rounded-xl border p-5 text-sm text-muted-foreground"
        >
          Choose a valid date range.
        </p>
      ) : error ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border p-5 text-sm text-destructive"
        >
          {errorMessage(error, 'Failed to load album statistics')}{' '}
          <Button variant="outline" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      ) : isFetching ? (
        <p
          role="status"
          className="rounded-xl border bg-card p-5 text-sm text-muted-foreground"
        >
          Loading album statistics…
        </p>
      ) : (
        data && (
          <>
            <div className="grid divide-y overflow-hidden rounded-xl border bg-card sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <SummaryMetric label="Members in range" value={allRows.length} />
              <SummaryMetric
                label="Counting album credits"
                value={totalCredits}
                detail="One credit per author per album"
              />
              <SummaryMetric
                label={
                  minimumApplies
                    ? 'Members meeting minimum'
                    : 'Members with album credits'
                }
                value={
                  minimumApplies
                    ? `${met} / ${allRows.length}`
                    : allRows.filter((row) => row.albumCount > 0).length
                }
                detail={
                  minimumApplies
                    ? `${allRows.length - met} below the target`
                    : undefined
                }
              />
            </div>
            <div className="overflow-hidden rounded-xl border bg-background">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
                <h3 className="font-semibold">Member activity</h3>
                <span className="text-sm tabular-nums text-muted-foreground">
                  Showing {rows.length} of {allRows.length} members
                </span>
              </div>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="min-w-48">Member</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="min-w-36">
                        Counting albums
                      </TableHead>
                      <TableHead className="min-w-32">
                        Last event date
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">
                              {row.name
                                .trim()
                                .split(/\s+/)
                                .slice(0, 2)
                                .map((name) => name[0])
                                .join('')
                                .toUpperCase()}
                            </div>
                            <div className="min-w-0">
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
                              <p className="text-xs text-muted-foreground">
                                {row.email}
                              </p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={row.status} />
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1.5 py-1">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold tabular-nums">
                                {row.albumCount}
                                {minimumApplies ? ' / ' + minimum : ''}
                              </span>
                              {minimumApplies && row.albumCount >= minimum && (
                                <Badge
                                  variant="outline"
                                  className="border-success/30 bg-success-subtle text-success"
                                >
                                  Met
                                </Badge>
                              )}
                            </div>
                            {minimumApplies && (
                              <div
                                aria-hidden="true"
                                className="h-1.5 w-28 overflow-hidden rounded-full bg-muted"
                              >
                                <div
                                  className={cn(
                                    'h-full rounded-full',
                                    row.albumCount >= minimum
                                      ? 'bg-success'
                                      : 'bg-primary'
                                  )}
                                  style={{
                                    width: `${Math.min(100, (row.albumCount / minimum) * 100)}%`,
                                  }}
                                />
                              </div>
                            )}
                          </div>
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
                          className="h-32 text-center text-muted-foreground"
                        >
                          <div className="flex flex-col items-center justify-center gap-2">
                            <Images className="size-6" /> No matching members
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          </>
        )
      )}
    </section>
  )
}
