import { useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  getReviewQueueFn,
  transitionReviewFn,
} from '@/lib/albums/review-functions'
import type { ReviewAction } from '@/lib/albums/review-status'
import { errorMessage } from '@/lib/utils'

type Queue = 'review' | 'publication' | 'approved'
type QueueAlbum = Awaited<ReturnType<typeof getReviewQueueFn>>[number]

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Almaty',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

const EMPTY_QUEUE: Record<Queue, string> = {
  review: 'No albums awaiting review.',
  approved: 'No approved albums.',
  publication: 'No albums ready for publication.',
}

function AlbumFlags({ album }: { album: QueueAlbum }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant="outline">{album.listed ? 'Listed' : 'Unlisted'}</Badge>
      <span className="text-xs text-muted-foreground">
        {album.countsTowardSemesterTotal ? 'Counts' : 'Does not count'}
      </span>
    </div>
  )
}

function AlbumLink({ album }: { album: QueueAlbum }) {
  return (
    <Link
      to="/albums/$albumId"
      params={{ albumId: album.id }}
      className="font-medium hover:underline"
    >
      {album.title}
    </Link>
  )
}

function postText(album: QueueAlbum) {
  return [
    album.title,
    album.description,
    `by ${album.authors.map((author) => (author.telegramUsername ? '@' + author.telegramUsername : author.name)).join(', ')}`,
    `${typeof window === 'undefined' ? '' : window.location.origin}/albums/${album.id}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

function QueueAction({ album, queue }: { album: QueueAlbum; queue: Queue }) {
  const [open, setOpen] = useState(false)
  if (queue !== 'publication' && !album.canDecide)
    return (
      <span
        className="text-xs text-muted-foreground"
        title="Another reviewer must review this album"
      >
        Own album
      </span>
    )

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          {queue === 'review'
            ? 'Review'
            : queue === 'approved'
              ? 'Edit review'
              : 'Prepare post'}
        </Button>
      </DialogTrigger>
      {open && (
        <AlbumReviewDialog
          album={album}
          queue={queue}
          onClose={() => setOpen(false)}
        />
      )}
    </Dialog>
  )
}

function AlbumReviewDialog({
  album,
  queue,
  onClose,
}: {
  album: QueueAlbum
  queue: Queue
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const publication = queue === 'publication'
  const approved = queue === 'approved'
  const hasCoAuthors = album.authors.length > 1
  const [revisionMode, setRevisionMode] = useState(false)
  const requestChangesButton = useRef<HTMLButtonElement>(null)
  const [feedback, setFeedback] = useState('')
  const [deadline, setDeadline] = useState('')
  const [listed, setListed] = useState(approved ? album.listed : true)
  const [counting, setCounting] = useState(album.countsTowardSemesterTotal)
  const [confirmed, setConfirmed] = useState(!hasCoAuthors)
  const [busy, setBusy] = useState(false)

  async function transition(action: ReviewAction | 'settings') {
    setBusy(true)
    try {
      await transitionReviewFn({
        data: {
          albumId: album.id,
          action,
          feedback,
          revisionDeadline:
            action === 'revision' ? deadline || undefined : undefined,
          confirmedAuthors: confirmed,
          listed,
          countsTowardSemesterTotal: counting,
        },
      })
      await queryClient.invalidateQueries({ queryKey: ['albums'] })
      toast.success(
        action === 'approve'
          ? 'Album approved'
          : action === 'revision'
            ? 'Revision requested'
            : action === 'settings'
              ? 'Album settings saved'
              : 'Marked as posted locally'
      )
      onClose()
    } catch (error) {
      toast.error(errorMessage(error, 'Could not update review status'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <DialogContent
      className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
      showCloseButton={!busy}
      onEscapeKeyDown={(event) => busy && event.preventDefault()}
      onInteractOutside={(event) => busy && event.preventDefault()}
    >
      <DialogHeader>
        <DialogTitle>
          {publication
            ? 'Prepare publication'
            : revisionMode
              ? 'Request changes'
              : approved
                ? 'Edit review'
                : 'Review album'}
        </DialogTitle>
        <DialogDescription>{album.title}</DialogDescription>
      </DialogHeader>
      {publication ? (
        <>
          <div className="space-y-2">
            <Label htmlFor="channel-post">Channel post</Label>
            <Textarea
              id="channel-post"
              readOnly
              value={postText(album)}
              className="min-h-36 max-h-60 resize-y"
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={busy}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(postText(album))
                  toast.success('Channel post copied')
                } catch {
                  toast.error('Could not copy post')
                }
              }}
            >
              Copy channel post
            </Button>
            <Button disabled={busy} onClick={() => transition('publish')}>
              {busy ? 'Saving…' : 'Mark as posted locally'}
            </Button>
          </DialogFooter>
        </>
      ) : (
        <>
          <div className="space-y-4">
            <div className="space-y-1 text-sm">
              {album.description && (
                <p className="whitespace-pre-wrap break-words text-muted-foreground">
                  {album.description}
                </p>
              )}
              <Link
                to="/albums/$albumId"
                params={{ albumId: album.id }}
                className="font-medium text-primary hover:underline"
              >
                Open album
              </Link>
            </div>
            {revisionMode ? (
              <>
                <div className="space-y-2">
                  <Label htmlFor="review-feedback">Revision feedback</Label>
                  <Textarea
                    id="review-feedback"
                    maxLength={2000}
                    placeholder="Describe what needs to be corrected…"
                    value={feedback}
                    onChange={(event) => setFeedback(event.target.value)}
                    disabled={busy}
                    className="min-h-20"
                    autoFocus
                  />
                </div>
                {album.requestId && (
                  <div className="space-y-2">
                    <Label htmlFor="revision-deadline">
                      Revision deadline (Almaty)
                    </Label>
                    <Input
                      id="revision-deadline"
                      type="date"
                      value={deadline}
                      onChange={(event) => setDeadline(event.target.value)}
                      disabled={busy}
                    />
                    <p className="text-xs text-muted-foreground">
                      Optional. Keeps an upcoming deadline or adds three days if
                      it has passed.
                    </p>
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="review-unlisted"
                    checked={!listed}
                    onCheckedChange={(checked) => setListed(checked !== true)}
                    disabled={busy}
                  />
                  <Label htmlFor="review-unlisted">Keep unlisted</Label>
                </div>
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="review-counting"
                    checked={counting}
                    onCheckedChange={(checked) => setCounting(checked === true)}
                    disabled={busy}
                  />
                  <Label htmlFor="review-counting">
                    Counts toward semester total
                  </Label>
                </div>
                {hasCoAuthors && (
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Checkbox
                        id="review-coauthors"
                        checked={confirmed}
                        onCheckedChange={(checked) =>
                          setConfirmed(checked === true)
                        }
                        disabled={busy}
                      />
                      <Label htmlFor="review-coauthors">
                        {approved
                          ? 'Confirm co-authors'
                          : 'I have confirmed all co-authors'}
                      </Label>
                    </div>
                    <p className="pl-6 text-xs text-muted-foreground">
                      {album.authors
                        .slice(1)
                        .map((author) => author.name)
                        .join(', ')}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            {revisionMode ? (
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    setRevisionMode(false)
                    requestAnimationFrame(() =>
                      requestChangesButton.current?.focus()
                    )
                  }}
                  disabled={busy}
                >
                  Back
                </Button>
                <Button
                  onClick={() => transition('revision')}
                  disabled={busy || !feedback.trim()}
                >
                  {busy ? 'Saving…' : 'Request changes'}
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="outline"
                  ref={requestChangesButton}
                  onClick={() => setRevisionMode(true)}
                  disabled={busy}
                >
                  Request changes
                </Button>
                <Button
                  onClick={() => transition(approved ? 'settings' : 'approve')}
                  disabled={busy || (!approved && !confirmed)}
                >
                  {busy
                    ? 'Saving…'
                    : approved
                      ? 'Save settings'
                      : 'Approve album'}
                </Button>
              </>
            )}
          </DialogFooter>
        </>
      )}
    </DialogContent>
  )
}

export function ReviewQueue({ queue }: { queue: Queue }) {
  const {
    data: albums = [],
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['albums', 'review-queue', queue],
    queryFn: () => getReviewQueueFn({ data: { queue } }),
  })

  return (
    <div className="relative min-w-0 overflow-x-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Album</TableHead>
            <TableHead className="hidden md:table-cell">Event date</TableHead>
            <TableHead className="hidden lg:table-cell">Authors</TableHead>
            {queue === 'approved' && (
              <TableHead className="hidden sm:table-cell">
                Visibility / semester
              </TableHead>
            )}
            <TableHead className="text-right">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {isPending || isError || !albums.length ? (
            <TableRow>
              <TableCell
                colSpan={queue === 'approved' ? 5 : 4}
                className="h-24 text-center"
              >
                {isPending ? (
                  <span role="status" className="text-muted-foreground">
                    Loading albums…
                  </span>
                ) : isError ? (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-center gap-2"
                  >
                    Could not load albums.
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => refetch()}
                    >
                      Retry
                    </Button>
                  </div>
                ) : (
                  <span className="text-muted-foreground">
                    {EMPTY_QUEUE[queue]}
                  </span>
                )}
              </TableCell>
            </TableRow>
          ) : (
            albums.map((album) => {
              const date = dateFormatter.format(new Date(album.eventDate))
              const authors = album.authors
                .map((author) => author.name)
                .join(', ')
              return (
                <TableRow key={album.id}>
                  <TableCell className="max-w-[18rem] min-w-0 whitespace-normal">
                    <div className="space-y-1 break-words">
                      <AlbumLink album={album} />
                      {album.event &&
                        album.event.trim() !== album.title.trim() && (
                          <p className="text-xs text-muted-foreground">
                            {album.event}
                          </p>
                        )}
                      <p className="text-xs text-muted-foreground md:hidden">
                        {date}
                      </p>
                      <p className="text-xs text-muted-foreground lg:hidden">
                        {authors}
                      </p>
                      {queue === 'approved' && (
                        <div className="sm:hidden">
                          <AlbumFlags album={album} />
                        </div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{date}</TableCell>
                  <TableCell className="hidden max-w-[15rem] whitespace-normal lg:table-cell">
                    {authors}
                  </TableCell>
                  {queue === 'approved' && (
                    <TableCell className="hidden whitespace-normal sm:table-cell">
                      <AlbumFlags album={album} />
                    </TableCell>
                  )}
                  <TableCell className="text-right">
                    <QueueAction album={album} queue={queue} />
                  </TableCell>
                </TableRow>
              )
            })
          )}
        </TableBody>
      </Table>
    </div>
  )
}
