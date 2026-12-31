import * as React from 'react'
import { useNavigate, useRouter } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CheckCircle2,
  FolderOpen,
  Images,
  Loader2,
  Send,
  Share2,
  TriangleAlert,
  Users,
} from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { PageContainer } from '@/components/layout/page-container'
import { PageHeader } from '@/components/layout/page-header'
import { authClient } from '@/lib/auth/auth-client'
import {
  albumQueries,
  albumShareText,
  albumViewUrl,
  canApproveAlbum,
  canSubmitAlbumForReview,
  claimEditAccessFn,
  deletePhotoFn,
  setCoverPhotoFn,
  submitAlbumForReviewFn,
} from '@/lib/albums'
import type { AlbumPhoto } from '@/lib/albums'
import { getAccessRules } from '@/lib/access/access-rules'
import { hasAnyPermission, hasPermission } from '@/lib/roles'
import { useAlbumFavorites } from '@/lib/favorites/use-album-favorites'
import { useAlbumHearts } from '@/lib/favorites/use-album-hearts'
import { useUploads, revealUploadDetails } from '@/lib/albums/upload-manager'
import { driveFolderUrl } from '@/lib/albums/urls'
import { formatUtcDate } from '@/lib/format'
import { tombstoneCopy } from '@/lib/albums/tombstone'
import type { UserProfile } from '@/lib/user/types'
import { AlbumHeartButton } from '@/components/albums/album-heart-button'
import { AlbumManager } from '@/components/albums/album-manager'
import { AlbumReviewBadge } from '@/components/albums/album-review-badge'
import {
  PublishAlbumDialog,
  ReviewAlbumDialog,
} from '@/components/albums/album-review-dialogs'
import { AlbumStatusBadge } from '@/components/albums/album-status-badge'
import { AlbumStatusLegend } from '@/components/albums/album-status-legend'
import { AlbumStorageBadge } from '@/components/albums/album-storage-badge'
import { albumStorageWarning } from '@/lib/albums/warning'
import { PhotoGrid } from '@/components/albums/photo-grid'
import { AuthenticatedShell } from '@/components/root/authenticated-shell'
import { PublicAlbumsLayout } from '@/components/albums/public-layout'
import { useAsyncAction } from '@/hooks/use-async-action'
import { useBackNavigation } from '@/hooks/use-back-navigation'
import { errorMessage } from '@/lib/utils'
import { toast } from 'sonner'

interface AlbumPageProps {
  albumId: string
  edit?: string
  authUser: UserProfile | null
}

export function AlbumPage({ albumId, edit, authUser }: AlbumPageProps) {
  const navigate = useNavigate()
  const router = useRouter()
  const queryClient = useQueryClient()
  const goBack = useBackNavigation('/albums')
  const { run } = useAsyncAction()
  const { pending: submittingReview, run: runSubmitReview } = useAsyncAction()
  const { data: session } = authClient.useSession()
  const [reviewOpen, setReviewOpen] = React.useState(false)
  const [postOpen, setPostOpen] = React.useState(false)

  const { data: album, isLoading } = useQuery(albumQueries.detail(albumId))
  const canReviewAlbums = hasPermission(authUser, 'canReviewAlbums')
  const canApprovePublication = hasPermission(authUser, 'canApprovePublication')
  const canManageOrReview = hasAnyPermission(authUser, [
    'canManageAlbums',
    'canReviewAlbums',
    'canManageRequests',
  ])

  const { data: queueData } = useQuery({
    ...albumQueries.reviewQueue(),
    enabled: canApprovePublication && postOpen,
  })

  const canFavorite = authUser
    ? getAccessRules({
        isMember: authUser.isMember,
        role: (authUser.role as 'user' | 'admin' | null) ?? null,
        email: authUser.email,
      }).canFavorite
    : false
  const favorites = useAlbumFavorites(albumId, canFavorite)
  const hearts = useAlbumHearts(canFavorite)

  const invalidate = React.useCallback(() => {
    queryClient.invalidateQueries({
      queryKey: albumQueries.all,
      refetchType: 'all',
    })
    router.invalidate()
  }, [queryClient, router])

  React.useEffect(() => {
    if (!edit) return

    ;(async () => {
      if (!authUser) {
        toast.error('Please log in to join this album')
        navigate({ to: '/login' })
        return
      }
      try {
        await claimEditAccessFn({ data: { albumId, token: edit } })
        toast.success('You are now a co-author of this album')
      } catch (error) {
        toast.error(errorMessage(error, 'Could not join album'))
      }
      navigate({
        to: '/albums/$albumId',
        params: { albumId },
        search: {},
        replace: true,
      })
      invalidate()
    })()
  }, [edit, albumId, authUser, navigate, invalidate])

  // Refresh once uploads queued for this album finish.
  const uploads = useUploads().filter((j) => j.albumId === albumId)
  const activeUploads = uploads.filter(
    (j) => j.status === 'queued' || j.status === 'uploading'
  )
  const doneUploads = uploads.filter((j) => j.status === 'done')
  const doneRef = React.useRef(doneUploads.length)
  React.useEffect(() => {
    if (
      uploads.length > 0 &&
      activeUploads.length === 0 &&
      doneUploads.length > doneRef.current
    ) {
      doneRef.current = doneUploads.length
      invalidate()
    }
  }, [activeUploads.length, doneUploads.length, uploads.length, invalidate])

  const isLoggedIn = !!authUser
  const canManage = album ? album.access !== 'none' : false
  const showReviewBar = canManage || canReviewAlbums || canApprovePublication

  const handleShare = async () => {
    const origin = window.location.origin
    const url = albumViewUrl(origin, albumId)
    const text = album ? albumShareText(album, origin) : url
    if (typeof navigator !== 'undefined' && 'share' in navigator) {
      try {
        await navigator.share({
          title: album?.title ?? 'NU Image album',
          text,
          url,
        })
        return
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(text)
      toast.success('Copied to clipboard')
    } catch {
      toast.error('Could not copy link')
    }
  }

  const handleSubmitForReview = () =>
    runSubmitReview(async () => {
      await submitAlbumForReviewFn({ data: { albumId } })
      toast.success('Album submitted for review')
      invalidate()
    }, 'Failed to submit album for review')

  const overall =
    uploads.length === 0
      ? 0
      : Math.round((doneUploads.length / uploads.length) * 100)

  const handleSetCover = (photo: AlbumPhoto) =>
    run(async () => {
      await setCoverPhotoFn({ data: { albumId, fileId: photo.id } })
      toast.success('Cover photo updated')
      invalidate()
    }, 'Failed to set cover')

  const handleDeletePhoto = (photo: AlbumPhoto) =>
    run(async () => {
      await deletePhotoFn({ data: { albumId, fileId: photo.id } })
      toast.success('Photo deleted')
      invalidate()
    }, 'Failed to delete photo')

  const handleAlbumDeleted = () => {
    queryClient.invalidateQueries({
      queryKey: albumQueries.all,
      refetchType: 'all',
    })
    navigate({
      to: '/my-albums',
      search: { search: '', ownership: [] },
    })
  }

  const renderPage = (content: React.ReactNode) =>
    authUser ? (
      <AuthenticatedShell user={authUser}>{content}</AuthenticatedShell>
    ) : (
      <PublicAlbumsLayout user={null}>{content}</PublicAlbumsLayout>
    )

  if (isLoading && !album) {
    return renderPage(
      <PageContainer>
        <Skeleton className="h-9 w-72" />
        <Skeleton className="mt-2 h-5 w-96" />
        <div className="mt-6 grid grid-cols-2 gap-px sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {Array.from({ length: 12 }).map((_, i) => (
            <Skeleton key={i} className="aspect-square rounded-none" />
          ))}
        </div>
      </PageContainer>
    )
  }

  if (!album) {
    return renderPage(
      <PageContainer>
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Images />
            </EmptyMedia>
            <EmptyTitle>Album not found</EmptyTitle>
            <EmptyDescription>
              This album does not exist or is not shared. Ask the owner to turn
              on the public view link.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </PageContainer>
    )
  }

  if (album.tombstone) {
    const copy = tombstoneCopy(album.tombstone.reason)
    return renderPage(
      <PageContainer>
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Images />
            </EmptyMedia>
            <EmptyTitle>{copy.title}</EmptyTitle>
            <EmptyDescription>
              <strong>{album.title}</strong>
              <br />
              {copy.description} Deleted on{' '}
              {formatUtcDate(album.tombstone.deletedAt)}.
            </EmptyDescription>
          </EmptyHeader>
          <Button asChild variant="secondary">
            <a href="/albums">Browse albums</a>
          </Button>
        </Empty>
      </PageContainer>
    )
  }

  const coAuthorIds = album.authors
    .filter((a) => a.id !== album.ownerUserId)
    .map((a) => a.id)
  const reviewerCanApprove = authUser
    ? canApproveAlbum({
        reviewerId: authUser.id,
        reviewerRole: authUser.role,
        ownerUserId: album.ownerUserId,
        coAuthorIds,
      })
    : false

  return renderPage(
    <PageContainer>
      <PageHeader
        title={album.title}
        description={album.description || undefined}
        onBack={isLoggedIn ? goBack : undefined}
        actions={
          <>
            <AlbumHeartButton
              hearted={hearts?.isHearted(albumId) ?? false}
              count={album.heartCount}
              disabled={!hearts}
              onToggle={() => hearts?.toggle(albumId)}
              className="border"
            />
            {album.photos.length > 0 && (
              <Button asChild variant="secondary">
                <a
                  href={driveFolderUrl(album.driveFolderId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Opens this album's folder in Google Drive, where Drive's own Download button zips every photo"
                >
                  <FolderOpen />
                  Download
                </a>
              </Button>
            )}
            {!canManage && (
              <Button
                type="button"
                variant="secondary"
                onClick={handleShare}
                title="Share this album"
              >
                <Share2 />
                Share
              </Button>
            )}
          </>
        }
      />

      <div className="-mt-2 mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Users className="size-4" />
          {album.authors.map((a) => a.name).join(', ')}
        </span>
        <span aria-hidden="true">·</span>
        <span>Created {formatUtcDate(album.createdAt)}</span>
        <span aria-hidden="true">·</span>
        <span>
          {album.photos.length} photo{album.photos.length !== 1 ? 's' : ''}
        </span>
        {album.access === 'manager' && (
          <AlbumStorageBadge storage={album.storage} />
        )}
        {canManage && <AlbumStatusBadge status={album.status} />}
        {canManage && album.scheduledDeletionAt && (
          <span>Deletes {formatUtcDate(album.scheduledDeletionAt)}</span>
        )}
      </div>

      {showReviewBar && (
        <div className="mb-6 space-y-3 rounded-lg border bg-card p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <AlbumReviewBadge status={album.reviewStatus} />
              {album.requestId !== null && (
                <Badge variant="outline">
                  Request #{album.requestId}
                  {album.requestEventName ? ` · ${album.requestEventName}` : ''}
                </Badge>
              )}
              {album.reviewStatus === 'approved' && (
                <>
                  {!album.publicationDecidedAt ? (
                    <Badge variant="outline">Awaiting Internal</Badge>
                  ) : (
                    <>
                      <Badge variant={album.listed ? 'secondary' : 'outline'}>
                        {album.listed ? 'Listed' : 'Unlisted'}
                      </Badge>
                      {album.countsTowardSemesterTotal && (
                        <Badge variant="secondary">
                          Counts toward semester
                        </Badge>
                      )}
                      {album.postedAt && (
                        <Badge variant="outline">
                          Posted {formatUtcDate(album.postedAt)}
                        </Badge>
                      )}
                    </>
                  )}
                </>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {canManage && canSubmitAlbumForReview(album.reviewStatus) && (
                <Button
                  type="button"
                  size="sm"
                  disabled={submittingReview}
                  onClick={handleSubmitForReview}
                >
                  {submittingReview ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <CheckCircle2 />
                  )}
                  {album.reviewStatus === 'revision_required'
                    ? 'Resubmit for review'
                    : 'Submit for review'}
                </Button>
              )}
              {canReviewAlbums &&
                (album.reviewStatus === 'awaiting_review' ||
                  album.reviewStatus === 'approved') && (
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      album.reviewStatus === 'awaiting_review'
                        ? 'default'
                        : 'outline'
                    }
                    onClick={() => setReviewOpen(true)}
                  >
                    {album.reviewStatus === 'awaiting_review'
                      ? 'Review quality'
                      : 'Request revision'}
                  </Button>
                )}
              {canApprovePublication && album.reviewStatus === 'approved' && (
                <Button
                  type="button"
                  size="sm"
                  variant={album.publicationDecidedAt ? 'outline' : 'default'}
                  onClick={() => setPostOpen(true)}
                >
                  <Send />
                  Publish &amp; credit
                </Button>
              )}
            </div>
          </div>

          {album.reviewStatus === 'revision_required' &&
            album.reviewFeedback && (
              <Alert>
                <TriangleAlert />
                <AlertTitle>Revision requested</AlertTitle>
                <AlertDescription>{album.reviewFeedback}</AlertDescription>
              </Alert>
            )}
        </div>
      )}

      {albumStorageWarning(album.eventDate, new Date()) && (
        <Alert className="mb-6">
          <TriangleAlert />
          <AlertDescription>
            This album is over 2 years old and may be deleted if storage runs
            low.
          </AlertDescription>
        </Alert>
      )}

      {canManage && (
        <div className="mb-6">
          <AlbumManager
            album={album}
            currentUserId={session?.user?.id}
            isAdmin={authUser?.role === 'admin'}
            canManageOrReview={canManageOrReview}
            onChanged={invalidate}
            onRefreshed={(detail) => {
              queryClient.setQueryData(
                albumQueries.detail(albumId).queryKey,
                detail
              )
            }}
            onDeleted={handleAlbumDeleted}
          />
        </div>
      )}

      <PhotoGrid
        photos={album.photos}
        canManage={canManage}
        coverFileId={album.coverFileId}
        onSetCover={canManage ? handleSetCover : undefined}
        onDeletePhoto={canManage ? handleDeletePhoto : undefined}
        favorites={favorites}
        albumId={albumId}
      />

      {canManage && (
        <div className="mt-6">
          <AlbumStatusLegend />
        </div>
      )}

      {activeUploads.length > 0 && (
        <button
          type="button"
          onClick={() => revealUploadDetails(albumId)}
          className="fixed inset-x-0 bottom-4 z-40 mx-auto w-full max-w-sm rounded-lg border bg-background p-3 text-left shadow-lg transition-colors hover:bg-muted"
          title="Open upload details"
        >
          <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
            <span>Uploading photos…</span>
            <span>
              {doneUploads.length}/{uploads.length} · {overall}%
            </span>
          </div>
          <Progress value={overall} className="bg-primary/15" />
        </button>
      )}

      <ReviewAlbumDialog
        album={
          album
            ? {
                id: album.id,
                title: album.title,
                description: album.description,
                ownerUserId: album.ownerUserId,
                authors: album.authors,
                requestId: album.requestId,
                requestEventName: album.requestEventName,
                requestIsOpen: album.requestIsOpen,
                currentDeadline: album.currentDeadline,
                reviewStatus: album.reviewStatus,
                listed: album.listed,
                countsTowardSemesterTotal: album.countsTowardSemesterTotal,
                publicationDecidedAt: album.publicationDecidedAt,
                postedAt: album.postedAt,
                canApprove: reviewerCanApprove,
              }
            : null
        }
        open={reviewOpen}
        onOpenChange={setReviewOpen}
        onCompleted={invalidate}
      />

      <PublishAlbumDialog
        album={
          album
            ? {
                id: album.id,
                title: album.title,
                description: album.description,
                ownerUserId: album.ownerUserId,
                authors: album.authors,
                requestId: album.requestId,
                requestEventName: album.requestEventName,
                requestIsOpen: album.requestIsOpen,
                currentDeadline: album.currentDeadline,
                reviewStatus: album.reviewStatus,
                listed: album.listed,
                countsTowardSemesterTotal: album.countsTowardSemesterTotal,
                publicationDecidedAt: album.publicationDecidedAt,
                postedAt: album.postedAt,
                canApprove: reviewerCanApprove,
              }
            : null
        }
        publicChannelId={queueData?.publicChannelId ?? null}
        open={postOpen}
        onOpenChange={setPostOpen}
        onCompleted={invalidate}
      />
    </PageContainer>
  )
}
