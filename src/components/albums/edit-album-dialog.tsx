import * as React from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import type { AlbumDetail } from '@/lib/albums'
import {
  AlbumFormFields,
  isAlbumFormComplete,
  type AlbumFormValues,
} from './album-form-fields'

interface EditAlbumDialogProps {
  trigger: React.ReactElement
  album: AlbumDetail
  open: boolean
  onOpenChange: (open: boolean) => void
  busy: boolean
  onSave: (values: AlbumFormValues) => void
}

export function EditAlbumDialog({
  trigger,
  album,
  open,
  onOpenChange,
  busy,
  onSave,
}: EditAlbumDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
        showCloseButton={!busy}
      >
        <EditAlbumForm
          album={album}
          busy={busy}
          onCancel={() => onOpenChange(false)}
          onSave={onSave}
        />
      </DialogContent>
    </Dialog>
  )
}

function EditAlbumForm({
  album,
  busy,
  onCancel,
  onSave,
}: {
  album: AlbumDetail
  busy: boolean
  onCancel: () => void
  onSave: (values: AlbumFormValues) => void
}) {
  const [values, setValues] = React.useState<AlbumFormValues>(() => ({
    title: album.title,
    event: album.event,
    eventDate: album.eventDate ? new Date(album.eventDate) : undefined,
    description: album.description,
  }))
  const [submitted, setSubmitted] = React.useState(false)

  return (
    <>
      <DialogHeader className="text-left">
        <DialogTitle>Edit album</DialogTitle>
        <DialogDescription>{album.title}</DialogDescription>
      </DialogHeader>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!values.eventDate) {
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
          eventLocked={!!album.requestId}
          values={values}
          onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
        />
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={busy || !isAlbumFormComplete(values)}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}
