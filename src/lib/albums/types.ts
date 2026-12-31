import { z } from 'zod'
import { stringArrayParam } from '@/lib/search-params'
import type { AdminAlbumSearchSchema } from '@/lib/search-params'
import type { PaginationMeta } from '@/lib/pagination'
import type { TombstoneReason } from '@/lib/albums/tombstone'
import type { PhotoRequestStatus } from '@/lib/requests/status'
import type { AssignedRole, SystemRole } from '@/lib/roles/permissions'
import type { CountWarning } from './count-warning'
import type { AlbumReviewStatus } from './review'
import type { AlbumStatus } from './status'

export const ALBUM_CREATE_MIN_CLEARANCE = 3

export const AlbumOwnershipFilterSchema = z.enum(['owner', 'co-author'])
export type AlbumOwnershipFilter = z.infer<typeof AlbumOwnershipFilterSchema>

export const AlbumListFiltersSchema = z.object({
  search: z.string().trim().max(200).optional().default(''),
  ownership: stringArrayParam(AlbumOwnershipFilterSchema).default([]),
})
export type AlbumListFilters = z.infer<typeof AlbumListFiltersSchema>

export const AlbumSearchSchema = z.object({
  search: z.string().trim().max(200).optional().default(''),
})
export type AlbumSearch = z.infer<typeof AlbumSearchSchema>

export const AlbumListQuerySchema = AlbumListFiltersSchema.extend({
  limit: z.number().int().min(1).max(100).optional().default(24),
  cursor: z.string().max(500).nullable().optional().default(null),
})
export type AlbumListQuery = z.infer<typeof AlbumListQuerySchema>

export interface AlbumListPage {
  albums: AlbumSummary[]
  nextCursor: string | null
}

export const AlbumIdSchema = z.object({
  albumId: z.string(),
})

export const CreateAlbumSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200),
  description: z.string().max(1000).optional().default(''),
  event: z.string().max(200).optional().default(''),
  eventDate: z.string().optional().default(''),
  requestId: z.number().int().positive().nullable().optional(),
})

export const UpdateAlbumSchema = z.object({
  albumId: z.string(),
  title: z.string().min(1, 'Title is required').max(200).optional(),
  description: z.string().max(1000).optional(),
  event: z.string().max(200).optional(),
  eventDate: z.string().optional(),
  requestId: z.number().int().positive().nullable().optional(),
})

export const ApproveAlbumSchema = z.object({
  albumId: z.string().min(1),
})

export const PublishAlbumSchema = z.object({
  albumId: z.string().min(1),
  listed: z.boolean(),
  countsTowardSemesterTotal: z.boolean(),
  confirmedCoAuthorIds: z.array(z.string()).default([]),
  postToTelegram: z.boolean().default(false),
  telegramText: z
    .string()
    .trim()
    .max(4000, 'Post text must be 4000 characters or fewer.')
    .optional(),
})

export const RequestAlbumRevisionSchema = z.object({
  albumId: z.string().min(1),
  feedback: z
    .string()
    .trim()
    .min(1, 'Enter feedback for the authors.')
    .max(2000, 'Feedback must be 2000 characters or fewer.'),
  revisionDeadline: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid deadline date.')
    .optional(),
})

export const ClaimEditAccessSchema = z.object({
  albumId: z.string(),
  token: z.string(),
})

export const PhotoDetailsSchema = z.object({
  albumId: z.string(),
  fileId: z.string().min(1).max(200),
})

export const DeletePhotoSchema = z.object({
  albumId: z.string(),
  fileId: z.string(),
})

export const UPLOAD_BATCH_MAX = 10

export const ConfirmPhotoUploadsSchema = z.object({
  albumId: z.string(),
  fileIds: z.array(z.string().min(1).max(200)).min(1).max(UPLOAD_BATCH_MAX),
})

export const AcceptFewerPhotosSchema = z.object({
  albumId: z.string(),
  volumeKey: z.string().min(1).max(100),
})

export const SetCoverPhotoSchema = z.object({
  albumId: z.string(),
  fileId: z.string(),
})

export const RemoveMemberSchema = z.object({
  albumId: z.string(),
  userId: z.string(),
})

export const CreateUploadSessionsSchema = z.object({
  albumId: z.string(),
  files: z
    .array(
      z.object({
        fileName: z.string().min(1).max(255),
        mimeType: z.string().min(1).max(100),
        size: z
          .number()
          .int()
          .positive()
          .max(5 * 1024 * 1024 * 1024),
        md5: z
          .string()
          .regex(/^[0-9a-fA-F]{32}$/)
          .optional(),
      })
    )
    .min(1)
    .max(UPLOAD_BATCH_MAX),
})

export type AlbumAccessLevel = 'none' | 'owner' | 'editor' | 'manager'

export type AlbumFolderState =
  import('@/lib/google/google-drive').DriveFolderState

export interface AlbumAuthor {
  id: string
  name: string
  telegramUsername: string | null
  telegramChatId?: string | null
  coAuthorApproved?: boolean
}

export interface AlbumPhotoExif {
  cameraMake?: string
  cameraModel?: string
  exposureTime?: string
  aperture?: number
  focalLength?: number
  isoSpeed?: number
  width?: number
  height?: number
  whiteBalance?: string
}

export interface AlbumPhoto {
  id: string
  name: string
  capturedAt: string
}

export interface AlbumPhotoDetails {
  mimeType: string
  size: number | null
  exif: AlbumPhotoExif | null
}

export interface AlbumSummary {
  id: string
  ownerUserId: string
  title: string
  description: string
  event: string
  eventDate: string
  driveFolderId: string
  coverFileId: string | null
  coverUrl: string | null
  createdAt: string
  updatedAt: string
  ownership: 'owner' | 'co-author'
  coAuthorCount: number
  authors: AlbumAuthor[]
  heartCount: number
  requestId: number | null
  requestEventName: string | null
  reviewStatus: AlbumReviewStatus
  reviewFeedback: string | null
  reviewedAt: string | null
  listed: boolean
  countsTowardSemesterTotal: boolean
  publicationDecidedAt: string | null
  postedAt: string | null
}

export interface AlbumStorage {
  holder: 'buffer' | 'flamekeeper' | 'none'
  flamekeeperUserId: string | null
  flamekeeperName: string | null
}

export type AdminAlbumListFilters = z.infer<typeof AdminAlbumSearchSchema>
export type AdminAlbumListInput = z.input<typeof AdminAlbumSearchSchema>

export interface AdminAlbumRow {
  id: string
  title: string
  description: string
  event: string
  eventDate: string
  ownerUserId: string
  ownerName: string | null
  ownerEmail: string | null
  photoCount: number
  photoBytes: number
  createdAt: string
  rescuedAt: string | null
  scheduledDeletionAt: string | null
  status: AlbumStatus
  storage: AlbumStorage
  requestId: number | null
  requestEventName: string | null
  reviewStatus: AlbumReviewStatus
  reviewFeedback: string | null
  listed: boolean
  countsTowardSemesterTotal: boolean
  publicationDecidedAt: string | null
  postedAt: string | null
}

export interface AdminAlbumListResponse {
  albums: AdminAlbumRow[]
  pagination: PaginationMeta
}

export interface AlbumAuthorRow {
  userId: string
  name: string
  email: string
  image: string | null
  authorRole: 'owner' | 'co-author'
  coAuthorApproved: boolean
  role: SystemRole | null
  roles: AssignedRole[]
  status: string | null
  clearanceLevel: number | null
  telegramUsername: string | null
  telegramLinked: boolean
}

export interface LinkableRequestOption {
  id: number
  eventName: string
  organization: string
  eventDate: string
  status: PhotoRequestStatus
}

export interface ReviewQueueItem {
  id: string
  title: string
  description: string
  event: string
  eventDate: string
  coverUrl: string | null
  photoCount: number
  ownerUserId: string
  ownerName: string
  authors: AlbumAuthor[]
  requestId: number | null
  requestEventName: string | null
  requestIsOpen: boolean
  currentDeadline: string | null
  reviewStatus: AlbumReviewStatus
  reviewFeedback: string | null
  reviewedAt: string | null
  listed: boolean
  countsTowardSemesterTotal: boolean
  publicationDecidedAt: string | null
  postedAt: string | null
  createdAt: string
  canApprove: boolean
}

export interface ReviewQueueResponse {
  awaitingReview: ReviewQueueItem[]
  readyToPublish: ReviewQueueItem[]
  recentlyPublished: ReviewQueueItem[]
  publicChannelId: string | null
}

export interface AlbumDetail extends AlbumSummary {
  photos: AlbumPhoto[]
  photoBytes: number
  access: AlbumAccessLevel
  editShareToken: string | null
  folderState: AlbumFolderState
  rescuedAt: string | null
  scheduledDeletionAt: string | null
  status: AlbumStatus
  storage: AlbumStorage
  tombstone: { reason: TombstoneReason; deletedAt: string } | null
  countWarning: CountWarning | null
  reviewedByName: string | null
  postedByName: string | null
  requestIsOpen: boolean
  currentDeadline: string | null
}

export type UploadSessionResult =
  | { kind: 'session'; uploadUrl: string }
  | { kind: 'duplicate' }
  | { kind: 'needs-hash' }
  | { kind: 'failed'; message: string }

export type UploadConfirmResult =
  { kind: 'confirmed' } | { kind: 'failed'; message: string }

export interface UploadSession {
  uploadUrl: string
}
