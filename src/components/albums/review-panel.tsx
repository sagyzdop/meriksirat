import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import {
  getReviewStateFn,
  transitionReviewFn,
} from '@/lib/albums/review-functions'
import { REVIEW_LABELS } from '@/lib/albums/review-status'
import { cn, errorMessage } from '@/lib/utils'
import { toast } from 'sonner'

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

  const canSubmit =
    isOwner &&
    (data?.reviewStatus === 'draft' ||
      data?.reviewStatus === 'revision_required')

  return (
    <section aria-label="Album review" className="mb-5 space-y-3 border-y py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-1 text-sm">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-muted-foreground">Review</span>
            {data && (
              <span
                className={cn(
                  'font-medium',
                  data.reviewStatus === 'revision_required' && 'text-warning',
                  data.reviewStatus === 'approved' && 'text-success'
                )}
              >
                {REVIEW_LABELS[data.reviewStatus]}
              </span>
            )}
            {isPending && <span role="status">Loading…</span>}
            {isError && <span role="alert">Could not load review status</span>}
          </div>
          {data?.reviewStatus === 'approved' && (
            <p className="text-muted-foreground">
              {data.listed ? 'Listed' : 'Unlisted'}
              {' · '}
              {data.countsTowardSemesterTotal
                ? 'Counts toward semester total'
                : 'Does not count toward semester total'}
              {data.posted && ' · Posted'}
            </p>
          )}
        </div>
        {isError && (
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Retry
          </Button>
        )}
        {canSubmit && (
          <Button size="sm" disabled={submitting} onClick={submit}>
            {submitting
              ? 'Submitting…'
              : data.reviewStatus === 'draft'
                ? 'Submit for review'
                : 'Resubmit for review'}
          </Button>
        )}
      </div>
      {data?.reviewStatus === 'revision_required' && data.feedback && (
        <div className="space-y-1 text-sm">
          <p className="font-medium">Reviewer feedback</p>
          <p className="whitespace-pre-wrap break-words text-muted-foreground">
            {data.feedback}
          </p>
        </div>
      )}
    </section>
  )
}
