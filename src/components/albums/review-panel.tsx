import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, Check, ClipboardCheck, Send } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  getReviewStateFn,
  transitionReviewFn,
} from '@/lib/albums/review-functions'
import { REVIEW_LABELS, type ReviewStatus } from '@/lib/albums/review-status'
import { cn, errorMessage } from '@/lib/utils'
import { toast } from 'sonner'

const stages: ReviewStatus[] = ['draft', 'awaiting_review', 'approved']
const messages: Record<ReviewStatus, string> = {
  draft: 'Submit your album when the photos and details are ready.',
  awaiting_review: 'Your album is with a reviewer.',
  revision_required: 'Address the feedback, then resubmit your album.',
  approved: 'The album is approved.',
}
export function AlbumReviewPanel({
  albumId,
  isOwner,
}: {
  albumId: string
  isOwner: boolean
}) {
  const queryClient = useQueryClient()
  const [submitting, setSubmitting] = useState(false)
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['albums', 'review-state', albumId],
    queryFn: () => getReviewStateFn({ data: { albumId } }),
  })
  const current =
    data?.reviewStatus === 'revision_required'
      ? 1
      : stages.indexOf(data?.reviewStatus ?? 'draft')
  async function submit() {
    setSubmitting(true)
    try {
      await transitionReviewFn({ data: { albumId, action: 'submit' } })
      await queryClient.invalidateQueries({ queryKey: ['albums'] })
      toast.success('Album submitted for review')
    } catch (error) {
      toast.error(errorMessage(error, 'Could not submit album'))
    } finally {
      setSubmitting(false)
    }
  }
  return (
    <section className="mb-5 overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
        <h2 className="flex items-center gap-2 font-semibold">
          <ClipboardCheck className="size-5 text-primary" /> Album review
        </h2>
        {data && (
          <Badge
            variant="outline"
            className={cn(
              data.reviewStatus === 'revision_required' &&
                'border-warning/30 bg-warning-subtle text-warning',
              data.reviewStatus === 'approved' &&
                'border-success/30 bg-success-subtle text-success'
            )}
          >
            {REVIEW_LABELS[data.reviewStatus]}
          </Badge>
        )}
      </div>
      <div className="space-y-4 p-4">
        {isPending && (
          <p role="status" className="text-sm text-muted-foreground">
            Loading review status…
          </p>
        )}
        {isError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 text-sm"
          >
            Could not load review status.{' '}
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Retry
            </Button>
          </div>
        )}
        {data && (
          <>
            <ol
              className="grid grid-cols-2 gap-3 sm:grid-cols-3"
              aria-label="Album review progress"
            >
              {stages.map((stage, index) => {
                const completed =
                  index < current || data.reviewStatus === 'approved'
                return (
                  <li
                    key={stage}
                    aria-current={index === current ? 'step' : undefined}
                    className={cn(
                      'flex items-center gap-2 border-t-2 pt-2 text-xs font-medium',
                      completed
                        ? 'border-primary/70 text-foreground'
                        : index === current
                          ? 'border-primary text-primary'
                          : 'border-border text-muted-foreground'
                    )}
                  >
                    <span
                      className={cn(
                        'flex size-5 shrink-0 items-center justify-center rounded-full border',
                        completed &&
                          'border-primary bg-primary text-primary-foreground',
                        index === current && 'border-primary'
                      )}
                    >
                      {completed ? <Check className="size-3" /> : index + 1}
                    </span>
                    {REVIEW_LABELS[stage]}
                  </li>
                )
              })}
            </ol>
            <p className="text-sm text-muted-foreground">
              {messages[data.reviewStatus]}
            </p>
            {data.reviewStatus === 'approved' && (
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline">
                  {data.listed ? 'Listed' : 'Unlisted'}
                </Badge>
                <Badge variant="outline">
                  {data.countsTowardSemesterTotal
                    ? 'Counts toward semester total'
                    : 'Does not count'}
                </Badge>
                {data.posted && <Badge variant="outline">Posted</Badge>}
              </div>
            )}
            {data.reviewStatus === 'revision_required' && data.feedback && (
              <div className="flex items-start gap-3 rounded-lg border border-warning/25 bg-warning-subtle p-3">
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-warning" />
                <div className="min-w-0">
                  <p className="text-sm font-medium">Reviewer feedback</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">
                    {data.feedback}
                  </p>
                </div>
              </div>
            )}
            {isOwner &&
              (data.reviewStatus === 'draft' ||
                data.reviewStatus === 'revision_required') && (
                <Button disabled={submitting} onClick={submit}>
                  <Send />
                  {submitting
                    ? 'Submitting…'
                    : data.reviewStatus === 'draft'
                      ? 'Submit for review'
                      : 'Resubmit for review'}
                </Button>
              )}
          </>
        )}
      </div>
    </section>
  )
}
