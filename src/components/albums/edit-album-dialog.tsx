import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { albumQueries, canEditAlbumRequestLink } from '@/lib/albums'
import type { AlbumDetail } from '@/lib/albums'
import {
  AlbumFormFields,
  isAlbumFormComplete,
  type AlbumFormValues,
} from './album-form-fields'

interface EditAlbumDialogProps {
  album: AlbumDetail
  open: boolean
  onOpenChange: (open: boolean) => void
  busy: boolean
  canManageOrReview?: boolean
  onSave: (values: AlbumFormValues) => void
}

export function EditAlbumDialog({
  album,
  open,
  onOpenChange,
  busy,
  canManageOrReview = false,
  onSave,
}: EditAlbumDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <EditAlbumForm
          album={album}
          open={open}
          busy={busy}
          canManageOrReview={canManageOrReview}
          onCancel={() => onOpenChange(false)}
          onSave={onSave}
        />
      </DialogContent>
    </Dialog>
  )
}

function EditAlbumForm({
  album,
  open,
  busy,
  canManageOrReview,
  onCancel,
  onSave,
}: {
  album: AlbumDetail
  open: boolean
  busy: boolean
  canManageOrReview: boolean
  onCancel: () => void
  onSave: (values: AlbumFormValues) => void
}) {
  const [values, setValues] = React.useState<AlbumFormValues>(() => ({
    title: album.title,
    event: album.event,
    eventDate: album.eventDate ? new Date(album.eventDate) : undefined,
    description: album.description,
    requestId: album.requestId,
  }))
  const [submitted, setSubmitted] = React.useState(false)
  const { data: linkableRequests = [] } = useQuery({
    ...albumQueries.linkableRequests(),
    enabled: open,
  })

  const canEditLink = canEditAlbumRequestLink({
    reviewStatus: album.reviewStatus,
    canManageOrReview,
  })

  return (
    <>
      <DialogHeader>
        <DialogTitle>Edit album</DialogTitle>
        <DialogDescription>
          Update the title, linked request, event, date, and description.
        </DialogDescription>
      </DialogHeader>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!values.eventDate && values.requestId === null) {
            setSubmitted(true)
            return
          }
          onSave(values)
        }}
        className="space-y-4"
      >
        <AlbumFormFields
          idPrefix="album"
          eventDateError={submitted}
          values={values}
          onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
          linkableRequests={linkableRequests}
          currentLinkedLabel={
            album.requestId
              ? `#${album.requestId} — ${album.requestEventName ?? album.event}`
              : null
          }
          canEditRequestLink={canEditLink}
        />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || !isAlbumFormComplete(values)}>
            {busy ? 'Saving...' : 'Save'}
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}
