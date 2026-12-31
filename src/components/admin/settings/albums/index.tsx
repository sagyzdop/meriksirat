import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NumberField, validateRange } from '../components/number-field'
import { SaveBar } from '../components/save-bar'
import { SettingsSkeleton } from '../components/settings-skeleton'
import { useSaveSettings } from '../components/use-save-settings'
import { adminDashboardQueries } from '@/lib/admin/dashboard-queries'

function AlbumsForm({
  initialDays,
  initialChannelId,
}: {
  initialDays: number
  initialChannelId: string
}) {
  const [days, setDays] = useState(String(initialDays))
  const [channelId, setChannelId] = useState(initialChannelId)
  const { save, pending } = useSaveSettings()
  const error = validateRange(days, 1, 365)

  return (
    <div className="space-y-6">
      <NumberField
        id="albumDeletionNoticeDays"
        label="Scheduled deletion period (days)"
        helper="Admins can schedule an album for deletion from Album Management."
        value={days}
        onChange={setDays}
        min={1}
        max={365}
        error={error}
      />
      <div className="space-y-2">
        <Label htmlFor="publicTelegramChannelId">
          Public Telegram channel for album posts
        </Label>
        <Input
          id="publicTelegramChannelId"
          value={channelId}
          onChange={(e) => setChannelId(e.target.value)}
          placeholder="e.g. -1001234567890 or @nuimage"
          maxLength={120}
        />
        <p className="text-xs text-muted-foreground">
          Target channel where approved, listed albums are posted by the member
          bot. Separate from the audit log channel; on dev, this can point to
          the test log channel.
        </p>
      </div>
      <SaveBar
        pending={pending}
        disabled={error !== null}
        onSave={() =>
          save({
            albumDeletionNoticeDays: Number(days),
            publicTelegramChannelId: channelId.trim(),
          })
        }
      />
    </div>
  )
}

export function Page() {
  const { data: settings } = useQuery(adminDashboardQueries.settings())
  return settings ? (
    <AlbumsForm
      initialDays={settings.albumDeletionNoticeDays}
      initialChannelId={settings.publicTelegramChannelId ?? ''}
    />
  ) : (
    <SettingsSkeleton />
  )
}
