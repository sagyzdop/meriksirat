import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Send,
  Users,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  getReviewQueueFn,
  transitionReviewFn,
} from '@/lib/albums/review-functions'
import type { ReviewAction } from '@/lib/albums/review-status'
import { errorMessage } from '@/lib/utils'
import { toast } from 'sonner'

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Almaty',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

export function ReviewQueue({
  queue,
}: {
  queue: 'review' | 'publication' | 'approved'
}) {
  const queryClient = useQueryClient()
  const {
    data: albums = [],
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['albums', 'review-queue', queue],
    queryFn: () => getReviewQueueFn({ data: { queue } }),
  })
  const [deadlines, setDeadlines] = useState<Record<string, string>>({})
  const [feedback, setFeedback] = useState<Record<string, string>>({})
  const [confirmed, setConfirmed] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const review = queue !== 'publication'
  const approved = queue === 'approved'
  const [listed, setListed] = useState<Record<string, boolean>>({})
  const [counting, setCounting] = useState<Record<string, boolean>>({})
  async function transition(
    albumId: string,
    action: ReviewAction | 'settings'
  ) {
    setBusy(albumId)
    try {
      await transitionReviewFn({
        data: {
          albumId,
          action,
          feedback: feedback[albumId],
          revisionDeadline:
            action === 'revision' ? deadlines[albumId] || undefined : undefined,
          confirmedAuthors: confirmed[albumId],
          listed: listed[albumId] ?? (action === 'approve' ? true : undefined),
          countsTowardSemesterTotal: counting[albumId],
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
    } catch (error) {
      toast.error(errorMessage(error, 'Could not update review status'))
    } finally {
      setBusy(null)
    }
  }
  const postText = (album: (typeof albums)[number]) =>
    [
      album.title,
      album.description,
      `by ${album.authors.map((author) => (author.telegramUsername ? '@' + author.telegramUsername : author.name)).join(', ')}`,
      `${typeof window === 'undefined' ? '' : window.location.origin}/albums/${album.id}`,
    ]
      .filter(Boolean)
      .join('\n\n')
  const Icon = review ? ClipboardCheck : Send
  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-lg border bg-card text-primary">
            <Icon className="size-5" />
          </div>
          <div>
            <h2 className="text-xl font-semibold tracking-tight">
              {approved
                ? 'Approved albums'
                : review
                  ? 'Review queue'
                  : 'Publication queue'}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {approved
                ? 'Manage listing and semester credits for approved albums.'
                : review
                  ? 'Check submitted albums before passing them to publication.'
                  : 'Copy the approved channel post and mark it posted locally.'}
            </p>
          </div>
        </div>
        {!isPending && !isError && (
          <Badge variant="outline" className="h-auto px-3 py-1.5 tabular-nums">
            {albums.length}{' '}
            {approved
              ? 'approved'
              : review
                ? 'awaiting review'
                : 'ready to publish'}
          </Badge>
        )}
      </header>
      {isPending && (
        <div
          role="status"
          className="rounded-xl border bg-card p-6 text-sm text-muted-foreground"
        >
          Loading albums…
        </div>
      )}
      {isError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-5 text-sm"
        >
          Could not load queue.{' '}
          <Button variant="outline" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      )}
      {!isPending && !isError && albums.length === 0 && (
        <div className="flex items-center gap-4 rounded-xl border border-dashed bg-card p-6">
          <CheckCircle2 className="size-8 shrink-0 text-muted-foreground" />
          <div>
            <p className="font-medium">You're all caught up</p>
            <p className="text-sm text-muted-foreground">
              No albums{' '}
              {approved
                ? 'approved yet'
                : review
                  ? 'waiting for review'
                  : 'ready for publication'}
              .
            </p>
          </div>
        </div>
      )}
      {albums.map((album) => (
        <article
          key={album.id}
          className="overflow-hidden rounded-xl border bg-card"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b p-4 sm:p-5">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <div className="min-w-0 flex-1">
                <Link
                  to="/albums/$albumId"
                  params={{ albumId: album.id }}
                  className="break-words text-base font-semibold hover:underline sm:text-lg"
                >
                  {album.title}
                </Link>
                <p className="mt-1 text-sm text-muted-foreground">
                  {album.event}
                </p>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <Calendar className="size-3.5 shrink-0" />
                    {dateFormatter.format(new Date(album.eventDate))}
                  </span>
                  <span className="flex items-start gap-1.5">
                    <Users className="mt-0.5 size-3.5 shrink-0" />
                    {album.authors.map((author) => author.name).join(', ')}
                  </span>
                </div>
              </div>
            </div>
            <Badge
              variant="outline"
              className={
                review && !approved
                  ? 'border-warning/30 bg-warning-subtle text-warning'
                  : 'border-success/30 bg-success-subtle text-success'
              }
            >
              {review && !approved ? 'Awaiting review' : 'Approved'}
            </Badge>
          </div>
          <div className="space-y-4 p-4 sm:p-5">
            {review ? (
              <>
                {album.description && (
                  <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
                    {album.description}
                  </p>
                )}
                <Link
                  to="/albums/$albumId"
                  params={{ albumId: album.id }}
                  className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                >
                  Open album <ArrowUpRight className="size-4" />
                </Link>
                <div className="space-y-2">
                  <label
                    htmlFor={`feedback-${album.id}`}
                    className="block text-sm font-medium"
                  >
                    Revision feedback
                  </label>
                  <Textarea
                    id={`feedback-${album.id}`}
                    maxLength={2000}
                    placeholder="Describe what needs to be corrected…"
                    value={feedback[album.id] ?? ''}
                    onChange={(e) =>
                      setFeedback((previous) => ({
                        ...previous,
                        [album.id]: e.target.value,
                      }))
                    }
                    disabled={busy !== null}
                    className="min-h-20 bg-background"
                  />
                  <p className="flex justify-between gap-2 text-xs text-muted-foreground">
                    <span>Required only when requesting changes.</span>
                    <span className="tabular-nums">
                      {(feedback[album.id] ?? '').length}/2000
                    </span>
                  </p>
                </div>
                {album.requestId && (
                  <div className="space-y-2">
                    <label
                      htmlFor={`deadline-${album.id}`}
                      className="block text-sm font-medium"
                    >
                      Revision deadline (Almaty)
                    </label>
                    <Input
                      id={`deadline-${album.id}`}
                      type="date"
                      value={deadlines[album.id] ?? ''}
                      onChange={(event) =>
                        setDeadlines((previous) => ({
                          ...previous,
                          [album.id]: event.target.value,
                        }))
                      }
                      disabled={!album.canDecide || busy !== null}
                    />
                    <p className="text-xs text-muted-foreground">
                      When requesting changes, leave blank to retain an upcoming
                      deadline or extend an elapsed deadline by three days.
                    </p>
                  </div>
                )}
                <div className="space-y-3">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      checked={
                        !(listed[album.id] ?? (approved ? album.listed : true))
                      }
                      onChange={(e) =>
                        setListed((previous) => ({
                          ...previous,
                          [album.id]: !e.target.checked,
                        }))
                      }
                      disabled={!album.canDecide || busy !== null}
                    />{' '}
                    Keep unlisted
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      checked={
                        counting[album.id] ?? album.countsTowardSemesterTotal
                      }
                      onChange={(e) =>
                        setCounting((previous) => ({
                          ...previous,
                          [album.id]: e.target.checked,
                        }))
                      }
                      disabled={!album.canDecide || busy !== null}
                    />{' '}
                    Counts toward semester total
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      checked={confirmed[album.id] ?? false}
                      onChange={(e) =>
                        setConfirmed((previous) => ({
                          ...previous,
                          [album.id]: e.target.checked,
                        }))
                      }
                      disabled={!album.canDecide || busy !== null}
                    />{' '}
                    I have confirmed all co-authors
                  </label>
                  {!album.canDecide && (
                    <p className="text-sm text-muted-foreground">
                      An album author cannot review their own album.
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    variant="outline"
                    onClick={() => transition(album.id, 'revision')}
                    disabled={
                      !album.canDecide ||
                      busy !== null ||
                      !feedback[album.id]?.trim()
                    }
                  >
                    Request changes
                  </Button>
                  <Button
                    onClick={() =>
                      transition(album.id, approved ? 'settings' : 'approve')
                    }
                    disabled={
                      !album.canDecide ||
                      busy !== null ||
                      (!approved && !confirmed[album.id])
                    }
                  >
                    {busy === album.id
                      ? 'Saving…'
                      : approved
                        ? 'Save settings'
                        : 'Approve album'}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold">Channel post</h3>
                  <div className="whitespace-pre-wrap break-words rounded-lg border bg-background p-4 text-sm">
                    {postText(album)}
                  </div>
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    variant="outline"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(postText(album))
                        toast.success('Channel post copied')
                      } catch {
                        toast.error('Could not copy post')
                      }
                    }}
                  >
                    <Copy /> Copy channel post
                  </Button>
                  <Button
                    disabled={busy !== null}
                    onClick={() => transition(album.id, 'publish')}
                  >
                    <Send />{' '}
                    {busy === album.id ? 'Saving…' : 'Mark as posted locally'}
                  </Button>
                </div>
              </>
            )}
          </div>
        </article>
      ))}
    </section>
  )
}
