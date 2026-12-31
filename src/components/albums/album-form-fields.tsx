import * as React from 'react'
import DatePicker from '@/components/shared/date-picker'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { formatUtcDate } from '@/lib/format'
import type { LinkableRequestOption } from '@/lib/albums/types'

export interface AlbumFormValues {
  title: string
  event: string
  eventDate: Date | undefined
  description: string
  requestId: number | null
}

export const isAlbumFormComplete = (values: AlbumFormValues) =>
  !!values.title.trim() && (values.requestId !== null || !!values.event.trim())

interface AlbumFormFieldsProps {
  idPrefix: string
  values: AlbumFormValues
  onChange: (patch: Partial<AlbumFormValues>) => void
  hints?: boolean
  eventDateError?: boolean
  linkableRequests?: LinkableRequestOption[]
  currentLinkedLabel?: string | null
  canEditRequestLink?: boolean
}

export function AlbumFormFields({
  idPrefix,
  values,
  onChange,
  hints,
  eventDateError,
  linkableRequests = [],
  currentLinkedLabel,
  canEditRequestLink = true,
}: AlbumFormFieldsProps) {
  const isForRequest = values.requestId !== null
  const [forRequestToggle, setForRequestToggle] =
    useRequestToggleState(isForRequest)

  const handleToggle = (checked: boolean) => {
    setForRequestToggle(checked)
    if (!checked) {
      onChange({ requestId: null })
      return
    }
    if (linkableRequests.length === 1) {
      const only = linkableRequests[0]
      onChange({
        requestId: only.id,
        event: only.eventName,
        eventDate: new Date(only.eventDate),
      })
    }
  }

  const handleSelectRequest = (rawId: string) => {
    const id = Number(rawId)
    const found = linkableRequests.find((r) => r.id === id)
    if (!found) return
    onChange({
      requestId: found.id,
      event: found.eventName,
      eventDate: new Date(found.eventDate),
    })
  }

  const hasCurrentOption =
    values.requestId === null ||
    linkableRequests.some((r) => r.id === values.requestId)
  const fieldsLocked = values.requestId !== null

  return (
    <>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-title`}>Title</Label>
        <Input
          id={`${idPrefix}-title`}
          value={values.title}
          onChange={(e) => onChange({ title: e.target.value })}
          placeholder={hints ? 'e.g. Tech Room Trip 2026' : undefined}
          required
          maxLength={200}
        />
      </div>

      <div className="space-y-3 rounded-md border p-3">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-0.5">
            <Label htmlFor={`${idPrefix}-for-request`}>For a request</Label>
            <p className="text-xs text-muted-foreground">
              {canEditRequestLink
                ? 'Link this album to a photography request you took.'
                : 'Only staff can change the linked request after approval.'}
            </p>
          </div>
          <Switch
            id={`${idPrefix}-for-request`}
            checked={forRequestToggle}
            onCheckedChange={handleToggle}
            disabled={!canEditRequestLink}
          />
        </div>

        {forRequestToggle && (
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-request-select`}>Request</Label>
            {linkableRequests.length === 0 && !currentLinkedLabel ? (
              <p className="text-xs text-muted-foreground">
                You have no requests available to link. Take a request first or
                turn off &ldquo;For a request&rdquo; for a self-initiative
                album.
              </p>
            ) : (
              <Select
                value={values.requestId ? String(values.requestId) : ''}
                onValueChange={handleSelectRequest}
                disabled={!canEditRequestLink}
              >
                <SelectTrigger
                  id={`${idPrefix}-request-select`}
                  className="w-full"
                >
                  <SelectValue placeholder="Select a photography request..." />
                </SelectTrigger>
                <SelectContent>
                  {!hasCurrentOption && values.requestId !== null && (
                    <SelectItem value={String(values.requestId)}>
                      {currentLinkedLabel ?? `Request #${values.requestId}`}
                    </SelectItem>
                  )}
                  {linkableRequests.map((req) => (
                    <SelectItem key={req.id} value={String(req.id)}>
                      #{req.id} — {req.eventName} (
                      {formatUtcDate(req.eventDate)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-event`}>Event</Label>
        <Input
          id={`${idPrefix}-event`}
          value={values.event}
          onChange={(e) => onChange({ event: e.target.value })}
          placeholder={hints ? 'e.g. Annual Photography Workshop' : undefined}
          required={!fieldsLocked}
          disabled={fieldsLocked}
          maxLength={200}
        />
        {fieldsLocked && (
          <p className="text-xs text-muted-foreground">
            Locked to the linked request&apos;s event name and date.
          </p>
        )}
      </div>
      <div className="space-y-2">
        <Label>Event Date</Label>
        <DatePicker
          value={values.eventDate}
          onChange={(eventDate) => onChange({ eventDate })}
          disabled={fieldsLocked}
        />
        {eventDateError && !values.eventDate && !fieldsLocked && (
          <p role="alert" className="text-sm text-destructive">
            Event date is required
          </p>
        )}
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-description`}>Description</Label>
        <Textarea
          id={`${idPrefix}-description`}
          value={values.description}
          onChange={(e) => onChange({ description: e.target.value })}
          placeholder={hints ? 'Optional' : undefined}
          rows={3}
          maxLength={1000}
        />
      </div>
    </>
  )
}

function useRequestToggleState(initialLinked: boolean) {
  const [checked, setChecked] = React.useState(initialLinked)
  React.useEffect(() => {
    if (initialLinked) setChecked(true)
  }, [initialLinked])
  return [checked, setChecked] as const
}
