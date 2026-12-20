import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ClubCodeCard } from '../components/club-code-card'
import { SaveBar } from '../components/save-bar'
import { SettingsSkeleton } from '../components/settings-skeleton'
import { useSaveSettings } from '../components/use-save-settings'
import { Input } from '@/components/ui/input'
import { NumberField, validateRange } from '../components/number-field'
import { Label } from '@/components/ui/label'
import { adminDashboardQueries } from '@/lib/admin/dashboard-queries'

interface PageProps {
  clubCode?: string
  canBroadcast: boolean
}

function MembersForm({
  initial,
  initialMinimum,
  canManageMinimum,
}: {
  initial: string
  initialMinimum: number
  canManageMinimum: boolean
}) {
  const [calendarId, setCalendarId] = useState(initial)
  const [minimum, setMinimum] = useState(String(initialMinimum))
  const minimumError = validateRange(minimum, 0, 1000)
  const { save, pending } = useSaveSettings(['member-album-stats'])

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor="birthdaysCalendarId">Birthdays Calendar ID</Label>
        <Input
          id="birthdaysCalendarId"
          type="text"
          placeholder="c_xxxxx@group.calendar.google.com"
          value={calendarId}
          onChange={(e) => setCalendarId(e.target.value)}
        />
      </div>
      {canManageMinimum && (
        <NumberField
          id="minimumAlbumsPerSemester"
          label="Minimum albums per semester"
          helper="Spring and Fall only. Set 0 to turn it off."
          min={0}
          max={1000}
          value={minimum}
          onChange={setMinimum}
          error={minimumError}
        />
      )}
      <SaveBar
        disabled={canManageMinimum && Boolean(minimumError)}
        pending={pending}
        onSave={() =>
          save({
            birthdaysCalendarId: calendarId,
            ...(canManageMinimum
              ? { minimumAlbumsPerSemester: Number(minimum) }
              : {}),
          })
        }
      />
    </div>
  )
}

export function Page({ clubCode, canBroadcast }: PageProps) {
  const { data: settings } = useQuery(adminDashboardQueries.settings())

  return (
    <>
      {canBroadcast && clubCode ? <ClubCodeCard clubCode={clubCode} /> : null}
      {settings ? (
        <MembersForm
          initial={settings.birthdaysCalendarId || ''}
          initialMinimum={settings.minimumAlbumsPerSemester ?? 0}
          canManageMinimum={canBroadcast}
        />
      ) : (
        <SettingsSkeleton />
      )}
    </>
  )
}
