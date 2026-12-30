import * as React from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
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
import { useQuery } from '@tanstack/react-query'
import { listAlbumRequestOptionsFn } from '@/lib/albums/functions'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { formatDate } from '@/lib/format'
import { useAsyncAction } from '@/hooks/use-async-action'
import { createAlbumFn } from '@/lib/albums'
import { toDateOnlyString } from '@/lib/format'
import {
  AlbumFormFields,
  isAlbumFormComplete,
  type AlbumFormValues,
} from './album-form-fields'

const EMPTY: AlbumFormValues = {
  title: '',
  event: '',
  eventDate: undefined,
  description: '',
}

interface CreateAlbumDialogProps {
  trigger: React.ReactElement
  onCreated?: () => void
}

export function CreateAlbumDialog({
  trigger,
  onCreated,
}: CreateAlbumDialogProps) {
  const [open, setOpen] = React.useState(false)
  const [values, setValues] = React.useState(EMPTY)
  const { pending, run } = useAsyncAction()
  const [submitted, setSubmitted] = React.useState(false)
  const [forRequest, setForRequest] = React.useState(false)
  const [requestId, setRequestId] = React.useState('')
  const { data: requests = [], isPending: loadingRequests } = useQuery({
    queryKey: ['requests', 'album-options'],
    queryFn: () => listAlbumRequestOptionsFn(),
    enabled: open,
  })
  const selectRequest = (id: string) => {
    setRequestId(id)
    const request = requests.find((option) => String(option.id) === id)
    if (request)
      setValues((previous) => ({
        ...previous,
        event: request.event,
        eventDate: new Date(request.eventDate),
      }))
  }

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault()
    const { eventDate } = values
    if (!eventDate) {
      setSubmitted(true)
      return
    }
    void run(async () => {
      await createAlbumFn({
        data: {
          title: values.title.trim(),
          description: values.description.trim() || '',
          event: values.event.trim(),
          eventDate: toDateOnlyString(eventDate),
          requestId: forRequest ? Number(requestId) : undefined,
        },
      })
      toast.success('Album created')
      setOpen(false)
      setValues(EMPTY)
      setSubmitted(false)
      setForRequest(false)
      setRequestId('')
      onCreated?.()
    }, 'Failed to create album')
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
        showCloseButton={!pending}
      >
        <DialogHeader className="text-left">
          <DialogTitle>New album</DialogTitle>
          <DialogDescription>
            Creates a photo folder in Google Drive.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="flex items-center gap-2">
            <Switch
              id="for-request"
              checked={forRequest}
              onCheckedChange={(checked) => {
                setForRequest(checked)
                if (!checked) setRequestId('')
              }}
            />
            <Label htmlFor="for-request">For a request</Label>
          </div>
          {forRequest && (
            <div className="space-y-2">
              <Label htmlFor="album-request">Request</Label>
              <Select
                value={requestId}
                onValueChange={selectRequest}
                disabled={loadingRequests || requests.length === 0}
                required
              >
                <SelectTrigger
                  id="album-request"
                  className="w-full min-w-0 [&>[data-slot=select-value]]:min-w-0"
                >
                  <SelectValue
                    placeholder={
                      loadingRequests
                        ? 'Loading requests…'
                        : requests.length === 0
                          ? 'No available requests'
                          : 'Select a request'
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {requests.map((request) => (
                    <SelectItem key={request.id} value={String(request.id)}>
                      {request.event} ({formatDate(request.eventDate)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <AlbumFormFields
            idPrefix="new-album"
            values={values}
            onChange={(patch) => setValues((v) => ({ ...v, ...patch }))}
            hints
            eventDateError={submitted}
            eventLocked={forRequest}
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                pending ||
                !isAlbumFormComplete(values) ||
                (forRequest && !requestId)
              }
            >
              {pending && <Loader2 className="animate-spin" />}
              {pending ? 'Creating…' : 'Create'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
