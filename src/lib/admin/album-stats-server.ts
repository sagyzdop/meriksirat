import { and, eq, sql, type SQL } from 'drizzle-orm'
import { user, settings } from '@/db/schema'
import type { Database } from '@/db'
import type { DateRange } from '@/lib/semesters'
import type { MemberAlbumStatsRow, MemberStatus } from './album-stats'

// The correlated subquery starts from each distinct album, so an owner who is
// also present in album_member and each co-author receive exactly one credit.
export function countingAlbumAggregate(
  range?: DateRange,
  aggregate: 'count' | 'last' = 'count'
) {
  const value =
    aggregate === 'count' ? sql`count(*)` : sql`max("a"."event_date")`
  return sql<number | null>`(
    select ${value}
    from "album" as "a"
    where "a"."review_status" = 'approved' and "a"."counts_toward_semester_total" = 1
      ${range ? sql`and "a"."event_date" >= ${range.start.getTime()} and "a"."event_date" < ${range.end.getTime()}` : sql``}
      and ("a"."owner_user_id" = "user"."id" or exists (
        select 1 from "album_member" as "am" where "am"."album_id" = "a"."id" and "am"."user_id" = "user"."id" and "am"."co_author_approved" = 1
      ))
    )`
}

export async function getMemberAlbumStats(
  database: Database,
  range: DateRange,
  status: MemberStatus,
  memberId?: string,
  search?: SQL
): Promise<MemberAlbumStatsRow[]> {
  const rows = await database
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      status: user.status,
      albumCount: countingAlbumAggregate(range),
      lastEventDate: countingAlbumAggregate(range, 'last'),
    })
    .from(user)
    .where(
      and(
        eq(user.isMember, true),
        status !== 'All' ? eq(user.status, status) : undefined,
        memberId ? eq(user.id, memberId) : undefined,
        search
      )
    )
    .orderBy(user.name, user.id)
    .all()

  return rows.map((row) => ({
    ...row,
    albumCount: Number(row.albumCount ?? 0),
    lastEventDate:
      row.lastEventDate == null
        ? null
        : new Date(Number(row.lastEventDate)).toISOString(),
  }))
}

export async function readAlbumMinimum(database: Database): Promise<number> {
  const row = await database
    .select({ minimum: settings.minimumAlbumsPerSemester })
    .from(settings)
    .where(eq(settings.id, 'global'))
    .get()
  return row?.minimum ?? 0
}
