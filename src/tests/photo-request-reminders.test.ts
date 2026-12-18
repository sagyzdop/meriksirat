import { describe, expect, it } from 'vitest'
import { dueDeadlineReminders } from '@/lib/requests/reminders'

const deadline = new Date('2027-01-10T00:00:00.000Z')

function baseCandidate(
  overrides: Partial<Parameters<typeof dueDeadlineReminders>[0]> = {}
) {
  return {
    effectiveDeadline: deadline,
    reminder3dSentAt: null,
    reminderDueDaySentAt: null,
    reminderOverdueSentAt: null,
    overdueInternalNotifiedAt: null,
    ...overrides,
  }
}

describe('dueDeadlineReminders (Asia/Almaty)', () => {
  it('fires 3-day reminder at or after 12:00 Almaty on day -3', () => {
    const beforeNoonAlmaty = new Date('2027-01-07T06:59:00Z') // 11:59 +05
    const atNoonAlmaty = new Date('2027-01-07T07:00:00Z') // 12:00 +05

    expect(dueDeadlineReminders(baseCandidate(), beforeNoonAlmaty)).toEqual([])
    expect(dueDeadlineReminders(baseCandidate(), atNoonAlmaty)).toEqual([
      'three_days',
    ])
  })

  it('does not re-send 3-day reminder once stamped', () => {
    const atNoonAlmaty = new Date('2027-01-07T07:00:00Z')
    expect(
      dueDeadlineReminders(
        baseCandidate({ reminder3dSentAt: atNoonAlmaty }),
        atNoonAlmaty
      )
    ).toEqual([])
  })

  it('fires due-day reminder at or after 12:00 Almaty on the deadline day', () => {
    const morningAlmaty = new Date('2027-01-10T06:30:00Z') // 11:30 +05
    const noonAlmaty = new Date('2027-01-10T07:00:00Z') // 12:00 +05

    expect(dueDeadlineReminders(baseCandidate(), morningAlmaty)).toEqual([])
    expect(dueDeadlineReminders(baseCandidate(), noonAlmaty)).toEqual([
      'due_day',
    ])
    expect(
      dueDeadlineReminders(
        baseCandidate({ reminderDueDaySentAt: noonAlmaty }),
        noonAlmaty
      )
    ).toEqual([])
  })

  it('fires overdue photographer and staff alerts at or after 09:00 Almaty next day', () => {
    const beforeNineAlmaty = new Date('2027-01-11T03:59:00Z') // 08:59 +05
    const atNineAlmaty = new Date('2027-01-11T04:00:00Z') // 09:00 +05

    expect(dueDeadlineReminders(baseCandidate(), beforeNineAlmaty)).toEqual([])
    expect(dueDeadlineReminders(baseCandidate(), atNineAlmaty)).toEqual([
      'overdue_photographer',
      'overdue_staff',
    ])
  })

  it('tracks photographer and staff overdue stamps independently', () => {
    const twoDaysLate = new Date('2027-01-12T01:00:00Z') // 06:00 +05, day +2
    expect(
      dueDeadlineReminders(
        baseCandidate({ reminderOverdueSentAt: twoDaysLate }),
        twoDaysLate
      )
    ).toEqual(['overdue_staff'])

    expect(
      dueDeadlineReminders(
        baseCandidate({
          reminderOverdueSentAt: twoDaysLate,
          overdueInternalNotifiedAt: twoDaysLate,
        }),
        twoDaysLate
      )
    ).toEqual([])
  })
})
