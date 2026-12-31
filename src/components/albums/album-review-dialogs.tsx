import * as React from 'react'
import { Link } from '@tanstack/react-router'
import { ExternalLink, Loader2, Send, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { TelegramPostPreview } from '@/components/shared/telegram-post-preview'
import { useAsyncAction } from '@/hooks/use-async-action'
import {
  albumTelegramPostHtml,
  approveAlbumFn,
  defaultCountsTowardSemesterTotal,
  defaultRevisionDeadlineIso,
  getShareOrigin,
  publishAlbumFn,
  requestAlbumRevisionFn,
} from '@/lib/albums'
import type { AlbumAuthor, AlbumReviewStatus } from '@/lib/albums'
import { formatUtcDate } from '@/lib/format'

export interface ReviewableAlbumTarget {
  id: string
  title: string
  description: string
  ownerUserId: string
  authors: AlbumAuthor[]
  requestId: number | null
  requestEventName: string | null
  requestIsOpen: boolean
  currentDeadline: string | null
  reviewStatus: AlbumReviewStatus
  listed: boolean
  countsTowardSemesterTotal: boolean
  publicationDecidedAt: string | null
  postedAt: string | null
  canApprove: boolean
}

interface ReviewAlbumDialogProps {
  album: ReviewableAlbumTarget | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onCompleted: () => void
}

export function ReviewAlbumDialog({
  album,
  open,
  onOpenChange,
  onCompleted,
}: ReviewAlbumDialogProps) {
  const { pending, run } = useAsyncAction()
  const isApproved = album?.reviewStatus === 'approved'

  const [mode, setMode] = React.useState<'approve' | 'revision'>('approve')
  const [feedback, setFeedback] = React.useState('')
  const [revisionDeadline, setRevisionDeadline] = React.useState('')

  React.useEffect(() => {
    if (!album || !open) return
    setMode(album.reviewStatus === 'approved' ? 'revision' : 'approve')
    setFeedback('')
    setRevisionDeadline(defaultRevisionDeadlineIso(album.currentDeadline))
  }, [album, open])

  if (!album) return null

  const handleApproveQuality = () =>
    run(async () => {
      await approveAlbumFn({ data: { albumId: album.id } })
      toast.success('Quality approved — sent to Internal for publishing')
      onOpenChange(false)
      onCompleted()
    }, 'Failed to approve album quality')

  const handleRequestRevision = () =>
    run(async () => {
      await requestAlbumRevisionFn({
        data: {
          albumId: album.id,
          feedback: feedback.trim(),
          revisionDeadline:
            album.requestId !== null && album.requestIsOpen && revisionDeadline
              ? revisionDeadline
              : undefined,
        },
      })
      toast.success('Revision requested')
      onOpenChange(false)
      onCompleted()
    }, 'Failed to request revision')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {isApproved ? 'Request quality revision' : 'Review album quality'}
          </DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-foreground">{album.title}</span>
            <Link
              to="/albums/$albumId"
              params={{ albumId: album.id }}
              className="inline-flex items-center gap-1 text-xs underline underline-offset-4 hover:text-primary"
            >
              Open photos
              <ExternalLink className="size-3" />
            </Link>
          </DialogDescription>
        </DialogHeader>

        {album.requestId !== null && (
          <p className="text-xs text-muted-foreground">
            Linked to Request #{album.requestId}
            {album.requestEventName ? ` — ${album.requestEventName}` : ''}
          </p>
        )}

        <Tabs
          value={mode}
          onValueChange={(val) => setMode(val as 'approve' | 'revision')}
        >
          {!isApproved && (
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="approve">Approve quality</TabsTrigger>
              <TabsTrigger value="revision">Request revision</TabsTrigger>
            </TabsList>
          )}

          {!isApproved && (
            <TabsContent value="approve" className="space-y-4 pt-3">
              {!album.canApprove && (
                <Alert variant="destructive">
                  <TriangleAlert />
                  <AlertDescription>
                    You cannot approve quality on an album you authored.
                  </AlertDescription>
                </Alert>
              )}

              <p className="text-sm text-muted-foreground">
                Approving quality confirms the photos meet club standards and
                hands the album to Internal for website listing, semester-total
                credit, co-author confirmation, and Telegram posting.
              </p>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  disabled={pending}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={pending || !album.canApprove}
                  onClick={handleApproveQuality}
                >
                  {pending && <Loader2 className="animate-spin" />}
                  Approve quality
                </Button>
              </DialogFooter>
            </TabsContent>
          )}

          <TabsContent value="revision" className="space-y-4 pt-3">
            {isApproved && (
              <Alert>
                <TriangleAlert />
                <AlertDescription>
                  Sending a quality-approved album back will unlist it, clear
                  Internal&apos;s publication decision, and pause semester
                  credit until it is approved again.
                </AlertDescription>
              </Alert>
            )}

            <div className="space-y-2">
              <Label htmlFor="review-feedback">Feedback for authors</Label>
              <Textarea
                id="review-feedback"
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                rows={4}
                maxLength={2000}
                placeholder="Explain what needs to be fixed or adjusted..."
              />
            </div>

            {album.requestId !== null && album.requestIsOpen && (
              <div className="space-y-2">
                <Label htmlFor="revision-deadline">New album deadline</Label>
                <Input
                  id="revision-deadline"
                  type="date"
                  value={revisionDeadline}
                  onChange={(e) => setRevisionDeadline(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Reminders will restart against this deadline (defaults to 3
                  days ahead if the previous deadline has passed).
                </p>
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={pending}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={pending || !feedback.trim()}
                onClick={handleRequestRevision}
              >
                {pending && <Loader2 className="animate-spin" />}
                Send back for revision
              </Button>
            </DialogFooter>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}

interface PublishAlbumDialogProps {
  album: ReviewableAlbumTarget | null
  publicChannelId: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onCompleted: () => void
}

export function PublishAlbumDialog({
  album,
  publicChannelId,
  open,
  onOpenChange,
  onCompleted,
}: PublishAlbumDialogProps) {
  const { pending, run } = useAsyncAction()

  const [listed, setListed] = React.useState(true)
  const [countsTowardSemester, setCountsTowardSemester] = React.useState(false)
  const [confirmedCoAuthors, setConfirmedCoAuthors] = React.useState<string[]>(
    []
  )
  const [postToTelegram, setPostToTelegram] = React.useState(false)
  const [telegramText, setTelegramText] = React.useState('')

  React.useEffect(() => {
    if (!album || !open) return
    const decided = album.publicationDecidedAt !== null
    setListed(decided ? album.listed : true)
    setCountsTowardSemester(
      decided
        ? album.countsTowardSemesterTotal
        : defaultCountsTowardSemesterTotal(album.requestId)
    )
    setConfirmedCoAuthors(
      album.authors
        .filter(
          (a) => a.id !== album.ownerUserId && (!decided || a.coAuthorApproved)
        )
        .map((a) => a.id)
    )
    setPostToTelegram(false)
    const origin = getShareOrigin()
    setTelegramText(
      albumTelegramPostHtml(
        {
          id: album.id,
          title: album.title,
          description: album.description,
          authors: album.authors,
        },
        origin
      )
    )
  }, [album, open])

  if (!album) return null

  const coAuthors = album.authors.filter((a) => a.id !== album.ownerUserId)

  const toggleCoAuthor = (userId: string, checked: boolean) => {
    setConfirmedCoAuthors((prev) =>
      checked
        ? [...new Set([...prev, userId])]
        : prev.filter((id) => id !== userId)
    )
  }

  const handleSave = () =>
    run(async () => {
      await publishAlbumFn({
        data: {
          albumId: album.id,
          listed,
          countsTowardSemesterTotal: countsTowardSemester,
          confirmedCoAuthorIds: confirmedCoAuthors,
          postToTelegram: listed && postToTelegram,
          telegramText:
            listed && postToTelegram ? telegramText.trim() : undefined,
        },
      })
      toast.success(
        listed && postToTelegram
          ? 'Saved and posted to Telegram'
          : 'Publication and semester credit saved'
      )
      onOpenChange(false)
      onCompleted()
    }, 'Failed to save publication settings')

  const canPost = listed && !!publicChannelId

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Publish &amp; credit</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-foreground">{album.title}</span>
            <Link
              to="/albums/$albumId"
              params={{ albumId: album.id }}
              className="inline-flex items-center gap-1 text-xs underline underline-offset-4 hover:text-primary"
            >
              Open photos
              <ExternalLink className="size-3" />
            </Link>
          </DialogDescription>
        </DialogHeader>

        {album.requestId !== null ? (
          <p className="text-xs text-muted-foreground">
            Linked to Request #{album.requestId}
            {album.requestEventName ? ` — ${album.requestEventName}` : ''}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Self-initiative album (not linked to a request)
          </p>
        )}

        <div className="space-y-3 rounded-md border p-3">
          <label className="flex items-start gap-3 text-sm">
            <Checkbox
              checked={listed}
              onCheckedChange={(checked) => {
                const next = !!checked
                setListed(next)
                if (!next) setPostToTelegram(false)
              }}
            />
            <span className="space-y-0.5 leading-snug">
              <span className="block font-medium">List on /albums</span>
              <span className="block text-xs text-muted-foreground">
                Uncheck to keep unlisted — hidden from the public gallery, still
                accessible by direct link for private requests.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-3 text-sm">
            <Checkbox
              checked={countsTowardSemester}
              onCheckedChange={(checked) => setCountsTowardSemester(!!checked)}
            />
            <span className="space-y-0.5 leading-snug">
              <span className="block font-medium">
                Counts toward semester total
              </span>
              <span className="block text-xs text-muted-foreground">
                {album.requestId !== null
                  ? 'On by default for request-linked albums.'
                  : 'Off by default for self-initiative albums.'}
              </span>
            </span>
          </label>
        </div>

        {coAuthors.length > 0 && (
          <div className="space-y-2 rounded-md border p-3">
            <Label className="text-xs uppercase text-muted-foreground">
              Confirm co-authors for semester credit
            </Label>
            <div className="space-y-2">
              {coAuthors.map((coAuthor) => (
                <label
                  key={coAuthor.id}
                  className="flex items-center gap-2.5 text-sm"
                >
                  <Checkbox
                    checked={confirmedCoAuthors.includes(coAuthor.id)}
                    onCheckedChange={(checked) =>
                      toggleCoAuthor(coAuthor.id, !!checked)
                    }
                  />
                  <span>
                    {coAuthor.name}
                    {coAuthor.telegramUsername
                      ? ` (@${coAuthor.telegramUsername})`
                      : ''}
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-3 rounded-md border p-3">
          <label className="flex items-start gap-3 text-sm">
            <Checkbox
              checked={postToTelegram && canPost}
              disabled={!canPost}
              onCheckedChange={(checked) => setPostToTelegram(!!checked)}
            />
            <span className="space-y-0.5 leading-snug">
              <span className="block font-medium">
                {album.postedAt
                  ? 'Post to Telegram again'
                  : 'Post to Telegram channel'}
              </span>
              <span className="block text-xs text-muted-foreground">
                {!listed
                  ? 'Only listed albums can be posted to the public channel.'
                  : album.postedAt
                    ? `Already posted on ${formatUtcDate(album.postedAt)}.`
                    : 'Send an announcement via the member bot after saving.'}
              </span>
            </span>
          </label>

          {listed && !publicChannelId && (
            <Alert variant="destructive">
              <TriangleAlert />
              <AlertDescription>
                No public Telegram channel is configured yet. Set one in{' '}
                <Link
                  to="/admin/settings/albums"
                  className="font-medium underline underline-offset-4"
                >
                  Settings → Albums
                </Link>
                .
              </AlertDescription>
            </Alert>
          )}

          {postToTelegram && canPost && (
            <div className="space-y-2 pt-1">
              <p className="text-xs text-muted-foreground">
                Target channel:{' '}
                <code className="font-mono">{publicChannelId}</code>
              </p>
              <Label htmlFor="telegram-post-text">Post text</Label>
              <Textarea
                id="telegram-post-text"
                value={telegramText}
                onChange={(e) => setTelegramText(e.target.value)}
                rows={6}
                maxLength={4000}
              />
              <p className="text-xs text-muted-foreground">
                Sent with Telegram HTML formatting ({'<b>bold</b>'},{' '}
                {'<i>italic</i>'}, {'<tg-spoiler>spoiler</tg-spoiler>'}).
              </p>
              <TelegramPostPreview text={telegramText} />
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={
              pending || (postToTelegram && canPost && !telegramText.trim())
            }
            onClick={handleSave}
          >
            {pending ? (
              <Loader2 className="animate-spin" />
            ) : postToTelegram && canPost ? (
              <Send />
            ) : null}
            {postToTelegram && canPost ? 'Save & post to Telegram' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
