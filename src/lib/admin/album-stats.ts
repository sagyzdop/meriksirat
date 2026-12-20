import {
  belowMinimumEnabled,
  customDateRange,
  semesterAt,
  semesterRange,
} from '../semesters'
import type { DateRange, Semester } from '../semesters'

export const MEMBER_STATUSES = ['Active', 'Inactive', 'Alumni', 'All'] as const
export type MemberStatus = (typeof MEMBER_STATUSES)[number]
export interface AlbumStatsFilter {
  semester: Semester | 'Custom'
  year: number
  from?: string
  through?: string
  status: MemberStatus
}

export interface MemberAlbumStatsRow {
  id: string
  name: string
  email: string
  status: string | null
  albumCount: number
  lastEventDate: string | null
}

export function initialAlbumStatsFilter(now = new Date()): AlbumStatsFilter {
  const { year, semester } = semesterAt(now)
  return { year, semester, status: 'Active' }
}

export function albumStatsRange(filter: AlbumStatsFilter): DateRange {
  if (filter.semester !== 'Custom')
    return semesterRange(filter.year, filter.semester)
  if (!filter.from || !filter.through) throw new RangeError('Choose both dates')
  return customDateRange(filter.from, filter.through)
}

export function albumMinimumApplies(filter: AlbumStatsFilter, minimum: number) {
  return belowMinimumEnabled(
    filter.semester === 'Custom' ? null : filter.semester,
    minimum
  )
}

export function filterBelowMinimum(
  rows: MemberAlbumStatsRow[],
  filter: AlbumStatsFilter,
  minimum: number,
  enabled: boolean
) {
  return enabled && albumMinimumApplies(filter, minimum)
    ? rows.filter((row) => row.albumCount < minimum)
    : rows
}

function csvCell(value: string | number | null) {
  const text = String(value ?? '')
  // Guard spreadsheet formulas in user-controlled names/emails.
  const safe = /^[\t\r\n ]*[=+\-@]|^[\t\r\n]/.test(text) ? "'" + text : text
  return '"' + safe.replaceAll('"', '""') + '"'
}

export function memberAlbumStatsCsv(
  rows: MemberAlbumStatsRow[],
  minimum: number | null
) {
  const table = [
    [
      'Member',
      'Email',
      'Status',
      'Counting albums',
      'Minimum',
      'Last event date',
    ],
    ...rows.map((row) => [
      row.name,
      row.email,
      row.status,
      row.albumCount,
      minimum,
      row.lastEventDate
        ? new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Almaty',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(new Date(row.lastEventDate))
        : null,
    ]),
  ]
  return (
    '\uFEFF' +
    table.map((line) => line.map(csvCell).join(',')).join('\r\n') +
    '\r\n'
  )
}
