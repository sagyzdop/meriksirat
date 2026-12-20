import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { MEMBER_STATUSES, albumStatsRange } from './album-stats'
import { UserError } from '@/lib/user-error'

const albumStatsSchema = z.object({
  semester: z.enum(['Spring', 'Summer', 'Fall', 'Custom']),
  year: z.number().int().min(1000).max(9998),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  through: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  status: z.enum(MEMBER_STATUSES).default('Active'),
  memberId: z.string().min(1).optional(),
})

export const getMemberAlbumStatsFn = createServerFn({ method: 'GET' })
  .validator(albumStatsSchema)
  .handler(async ({ data }) => {
    const { adminContext } = await import('@/lib/admin/server')
    const { getMemberAlbumStats, readAlbumMinimum } =
      await import('./album-stats-server')
    const { database } = await adminContext(['canViewMemberStats'])
    let range
    try {
      range = albumStatsRange(data)
    } catch {
      throw new UserError('Choose a valid date range')
    }

    const [rows, minimum] = await Promise.all([
      getMemberAlbumStats(database, range, data.status, data.memberId),
      readAlbumMinimum(database),
    ])
    return { rows, minimum }
  })
