import { describe, expect, it } from 'vitest'
import {
  formatAlbumLog,
  formatBanLog,
  formatBookingLog,
  formatRequestLog,
  visibleLength,
  type BookingLogData,
} from '@/lib/telegram/log-format'

// Club time is UTC+5, so 09:00Z renders as 14:00.
const at = (iso: string) => new Date(iso)

const base: BookingLogData = {
  bookingId: 142,
  event: 'booked',
  userName: 'Aida Nurlanova (@aida_n)',
  equipmentNames: ['Sony A7 III', 'Rode VideoMic'],
  itemStatuses: ['booked', 'booked'],
  startTime: at('2026-10-27T09:00:00Z'),
  endTime: at('2026-10-27T11:00:00Z'),
  eventDetails: 'Debate club recording',
  url: 'https://example.com/admin/bookings/142',
  now: at('2026-10-27T08:00:00Z'),
}

const link = '🔗 <a href="https://example.com/admin/bookings/142">Link</a>'

describe('formatBookingLog', () => {
  it('names the member in the header when they acted', () => {
    expect(formatBookingLog(base)).toBe(
      [
        '🆕 Booked by Aida Nurlanova (@aida_n)',
        '',
        '📷 Sony A7 III, Rode VideoMic',
        '💬 Debate club recording',
        '',
        '🕑 Oct 27, 14:00–16:00',
        link,
        '#booking142',
      ].join('\n')
    )
  })

  it('shows pickup time and keeps event details on later events', () => {
    const text = formatBookingLog({
      ...base,
      event: 'returned',
      itemStatuses: ['returned', 'returned'],
      startedAt: at('2026-10-27T08:45:00Z'),
    })
    expect(text).toBe(
      [
        '✅ Returned by Aida Nurlanova (@aida_n)',
        '',
        '📷 Sony A7 III, Rode VideoMic',
        '💬 Debate club recording',
        '',
        '🕑 Oct 27, 14:00–16:00 (picked up at 13:45)',
        link,
        '#booking142',
      ].join('\n')
    )
  })

  it('renders extensions with the cleared overdue flag', () => {
    const text = formatBookingLog({
      ...base,
      event: 'extended',
      endTime: at('2026-10-27T11:30:00Z'),
      extendedMinutes: 30,
      overdueCleared: true,
    })
    expect(text).toContain('⏩ Extended +30 min by Aida Nurlanova (@aida_n)')
    expect(text).toContain('🕑 Oct 27, 14:00–16:30 (overdue cleared)')
  })

  it('attributes cron events to the system and names the member', () => {
    expect(formatBookingLog({ ...base, event: 'overdue' })).toContain(
      '⚠️ Overdue by system\n👤 Aida Nurlanova (@aida_n)'
    )
    expect(formatBookingLog({ ...base, event: 'auto_cancelled' })).toContain(
      '⏱ Auto-cancelled (no pickup) by system'
    )
  })

  it('separates added items from existing ones', () => {
    const text = formatBookingLog({
      ...base,
      event: 'items_added',
      addedItems: ['Rode VideoMic'],
    })
    expect(text).toContain('📷 Sony A7 III\n➕ Rode VideoMic')
  })

  it('shows only what changed on an admin edit', () => {
    const text = formatBookingLog({
      ...base,
      event: 'edited',
      actorName: 'Dana Seitkali (@dana_s)',
      startTime: at('2026-10-27T10:00:00Z'),
      endTime: at('2026-10-27T12:00:00Z'),
      eventDetails: 'Debate finals recording',
      previous: {
        startTime: base.startTime,
        endTime: base.endTime,
        eventDetails: 'Debate club recording',
      },
    })
    expect(text).toContain(
      '✏️ Edited by Dana Seitkali (@dana_s)\n👤 Aida Nurlanova (@aida_n)'
    )
    expect(text).toContain('🕑 Oct 27, 14:00–16:00 → 15:00–17:00')
    expect(text).toContain('💬 Debate club recording → Debate finals recording')
  })

  it('omits the details line when an edit leaves them unchanged', () => {
    const text = formatBookingLog({
      ...base,
      event: 'edited',
      previous: {
        startTime: base.startTime,
        endTime: base.endTime,
        eventDetails: base.eventDetails,
      },
    })
    expect(text).toContain('🕑 Oct 27, 14:00–16:00\n')
    expect(text).not.toContain('💬')
    expect(text).not.toContain('👤')
  })

  it('strikes through the items in a partial cancellation', () => {
    const text = formatBookingLog({
      ...base,
      event: 'cancelled',
      itemStatuses: ['booked', 'cancelled'],
    })
    expect(text).toContain('❌ Cancelled 1 of 2 by Aida Nurlanova (@aida_n)')
    expect(text).toContain('📷 Sony A7 III, <s>Rode VideoMic</s>')
  })

  it('renders a full cancellation without a count', () => {
    const text = formatBookingLog({
      ...base,
      event: 'cancelled',
      actorName: 'Dana Seitkali (@dana_s)',
      itemStatuses: ['cancelled', 'cancelled'],
      reason: 'Camera sent for repair',
    })
    expect(text).toContain('❌ Cancelled by Dana Seitkali (@dana_s)')
    expect(text).toContain('📷 Sony A7 III, Rode VideoMic')
    expect(text).toContain('Reason: Camera sent for repair')
  })

  it('drops the link on deletion but keeps the hashtag', () => {
    const text = formatBookingLog({
      ...base,
      event: 'deleted',
      actorName: 'Dana Seitkali (@dana_s)',
    })
    expect(text).not.toContain('🔗')
    expect(text.endsWith('🕑 Oct 27, 14:00–16:00\n#booking142')).toBe(true)
  })

  it('adds the year only outside the current year', () => {
    const text = formatBookingLog({
      ...base,
      startTime: at('2027-01-03T05:00:00Z'),
      endTime: at('2027-01-03T07:00:00Z'),
    })
    expect(text).toContain('🕑 Jan 3, 2027, 10:00–12:00')
  })

  it('shows both days for bookings that cross midnight', () => {
    const text = formatBookingLog({
      ...base,
      startTime: at('2026-10-27T17:00:00Z'),
      endTime: at('2026-10-27T20:00:00Z'),
    })
    expect(text).toContain('🕑 Oct 27, 22:00 – Oct 28, 01:00')
  })

  it('escapes HTML in user-provided text', () => {
    const text = formatBookingLog({
      ...base,
      userName: 'A <b>&</b> B',
      eventDetails: '<script>',
    })
    expect(text).toContain('by A &lt;b&gt;&amp;&lt;/b&gt; B')
    expect(text).toContain('💬 &lt;script&gt;')
  })

  it('clips long free text', () => {
    const text = formatBookingLog({ ...base, eventDetails: 'x'.repeat(500) })
    const details = text.split('\n').find((line) => line.startsWith('💬'))!
    expect(details.length).toBeLessThan(210)
    expect(details.endsWith('…')).toBe(true)
  })

  it('can collapse the equipment list to a count', () => {
    expect(formatBookingLog(base, { compactEquipment: true })).toContain(
      '📷 2 items'
    )
  })
})

describe('formatAlbumLog', () => {
  const album = {
    albumId: 'x7Kp2QaZ9m',
    albumTitle: 'Autumn Fest',
    actorName: 'Aida Nurlanova (@aida_n)',
    url: 'https://example.com/albums/x7Kp2QaZ9m',
  }
  const albumLink =
    '🔗 <a href="https://example.com/albums/x7Kp2QaZ9m">Link</a>'

  it('renders edits with the title set apart', () => {
    expect(
      formatAlbumLog({
        ...album,
        action: 'updated',
        details: ['Title: Fall Fest → Autumn Fest'],
      })
    ).toBe(
      [
        '✏️ Album edited by Aida Nurlanova (@aida_n)',
        '',
        '🖼 Autumn Fest',
        '',
        'Title: Fall Fest → Autumn Fest',
        albumLink,
        '#x7Kp2QaZ9m',
      ].join('\n')
    )
  })

  it('names the editor who joined', () => {
    expect(formatAlbumLog({ ...album, action: 'member_added' })).toContain(
      '➕ Editor joined: Aida Nurlanova (@aida_n)'
    )
  })

  it('drops the link on deletion', () => {
    expect(formatAlbumLog({ ...album, action: 'deleted' })).toBe(
      [
        '🗑 Album deleted by Aida Nurlanova (@aida_n)',
        '',
        '🖼 Autumn Fest',
        '',
        '#x7Kp2QaZ9m',
      ].join('\n')
    )
  })

  it('formats review and Telegram posting actions', () => {
    expect(
      formatAlbumLog({ ...album, action: 'submitted_for_review' })
    ).toContain('📤 Album submitted for review by Aida Nurlanova (@aida_n)')

    const approved = formatAlbumLog({
      ...album,
      action: 'approved',
      details: ['Listed: yes', 'Counts toward semester: yes'],
    })
    expect(approved).toContain('✅ Album approved by Aida Nurlanova (@aida_n)')
    expect(approved).toContain('Listed: yes')

    const revision = formatAlbumLog({
      ...album,
      action: 'revision_requested',
      details: ['Feedback: Straighten horizons'],
    })
    expect(revision).toContain(
      '🟠 Revision requested by Aida Nurlanova (@aida_n)'
    )
    expect(revision).toContain('Feedback: Straighten horizons')

    expect(
      formatAlbumLog({ ...album, action: 'review_settings_updated' })
    ).toContain('⚙️ Album review settings updated by Aida Nurlanova (@aida_n)')

    expect(
      formatAlbumLog({ ...album, action: 'posted_to_telegram' })
    ).toContain('📣 Album posted to Telegram by Aida Nurlanova (@aida_n)')
  })
})

describe('visibleLength', () => {
  it('counts text after Telegram parses the HTML', () => {
    expect(visibleLength('<s>a&amp;b</s> <a href="x">Link</a>')).toBe(8)
  })
})

describe('formatBanLog', () => {
  it('shows who banned whom and why, escaping text', () => {
    const text = formatBanLog({
      action: 'banned',
      userName: 'Ann <b>',
      actorName: 'Admin',
      reason: 'deleted photos',
      url: 'https://x.test/admin/members/1',
    })
    expect(text).toContain('🚫 User banned by Admin')
    expect(text).toContain('Ann &lt;b&gt;')
    expect(text).toContain('Reason: deleted photos')
    expect(text).toContain('Link')
  })

  it('labels an unban without a reason line', () => {
    const text = formatBanLog({
      action: 'unbanned',
      userName: 'Ann',
      actorName: 'Admin',
    })
    expect(text).toContain('✅ User unbanned by Admin')
    expect(text).not.toContain('Reason')
  })
})

describe('formatRequestLog', () => {
  it('formats request actions with details, reason, link, and hashtag', () => {
    const text = formatRequestLog({
      requestId: 42,
      eventName: 'Winter <Gala>',
      organization: 'Student Gov',
      action: 'rejected',
      actorName: 'Dana (@dana_s)',
      reason: 'Outside campus',
      url: 'https://example.com/requests?search=%2342',
    })
    expect(text).toBe(
      [
        '⛔ Request rejected by Dana (@dana_s)',
        '',
        '📸 Winter &lt;Gala&gt; (Student Gov)',
        '',
        'Reason: Outside campus',
        '🔗 <a href="https://example.com/requests?search=%2342">Link</a>',
        '#request42',
      ].join('\n')
    )
  })

  it('formats take and swap actions with details', () => {
    const taken = formatRequestLog({
      requestId: 11,
      eventName: 'Hackathon',
      action: 'taken',
      actorName: 'Alikhan (@alikhan)',
      details: ['Photographers: 1/2'],
    })
    expect(taken).toContain('📸 Request taken by Alikhan (@alikhan)')
    expect(taken).toContain('Photographers: 1/2')
    expect(taken).toContain('#request11')

    const swapped = formatRequestLog({
      requestId: 11,
      eventName: 'Hackathon',
      action: 'swap_accepted',
      actorName: 'Bekzat (@bekzat)',
      details: ['Swap: @alikhan → @bekzat'],
    })
    expect(swapped).toContain('✅ Swap accepted by Bekzat (@bekzat)')
    expect(swapped).toContain('Swap: @alikhan → @bekzat')
  })
})
