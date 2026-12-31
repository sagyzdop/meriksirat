import { describe, expect, it } from 'vitest'
import {
  formatCustomerCompletedMessage,
  formatCustomerRejectedMessage,
  formatCustomerReopenedMessage,
  formatCustomerRequestDetail,
  formatCustomerTakenMessage,
  formatRequestCard,
  formatRequestPreview,
  formatTelegramHandle,
  requestCardReplyMarkup,
} from '@/lib/requests/format'

const sampleRequest = {
  id: 42,
  eventName: 'Winter <Gala> & Awards',
  organization: 'Student Gov',
  eventDate: new Date('2026-12-25T00:00:00.000Z'),
  eventTime: '18:00–21:00',
  location: 'Main Atrium',
  photographersNeeded: 2,
  reward: 'Dinner & certificates',
  defaultDeadline: new Date('2027-01-08T00:00:00.000Z'),
  customerName: 'Aida <NU>',
  customerTelegramUsername: 'aida_nu',
}

describe('request formatters', () => {
  it('formats telegram handle with username or escaped fallback name', () => {
    expect(formatTelegramHandle('Aida <NU>', 'aida_nu')).toBe('@aida_nu')
    expect(formatTelegramHandle('Aida <NU>', null)).toBe('Aida &lt;NU&gt;')
  })

  it('formats requests group card matching the club template', () => {
    const html = formatRequestCard(sampleRequest, 'pending', ['@delayrium'])
    expect(html).toBe(
      [
        '<b>📸 New Request #42</b>',
        '',
        '<i>Customer: @aida_nu</i>',
        '',
        'Winter &lt;Gala&gt; &amp; Awards',
        'Student Gov',
        '25 Dec 2026 | 18:00–21:00',
        'Main Atrium',
        'Dinner &amp; certificates',
        '',
        '<b>👥 Photographers: 1/2</b>',
        'Status: ⚪ Pending',
        '',
        'Photographers:',
        '• <i>@delayrium</i>',
        '',
        '<i>Reply to this card to message the client.</i>',
      ].join('\n')
    )
  })

  it('includes rejection reason on rejected cards and details', () => {
    const rejected = {
      ...sampleRequest,
      rejectionReason: 'Outside NU campus <policy>',
    }
    expect(formatRequestCard(rejected, 'rejected')).toContain(
      'Reason: Outside NU campus &lt;policy&gt;'
    )
    expect(formatCustomerRequestDetail(rejected, 'rejected')).toContain(
      'Reason: Outside NU campus &lt;policy&gt;'
    )
  })

  it('includes Take button only when status is pending', () => {
    expect(requestCardReplyMarkup(42, 'pending').inline_keyboard).toEqual([
      [{ text: '📸 Take', callback_data: 'take:42' }],
    ])
    expect(requestCardReplyMarkup(42, 'taken').inline_keyboard).toEqual([])
    expect(requestCardReplyMarkup(42, 'completed').inline_keyboard).toEqual([])
    expect(requestCardReplyMarkup(42, 'rejected').inline_keyboard).toEqual([])
    expect(requestCardReplyMarkup(42, 'cancelled').inline_keyboard).toEqual([])
  })

  it('formats customer request detail matching the club template', () => {
    const detail = formatCustomerRequestDetail(sampleRequest, 'pending', [
      '@delayrium',
    ])
    expect(detail).toBe(
      [
        '<b>📸 Request #42</b> — ⚪ Pending',
        '',
        'Winter &lt;Gala&gt; &amp; Awards',
        'Student Gov',
        '25 Dec 2026 | 18:00–21:00',
        'Main Atrium',
        'Dinner &amp; certificates',
        '',
        '<b>👥 Photographers (1/2):</b>',
        '• <i>@delayrium</i>',
        '',
        '⏳ Default deadline: 8 Jan 2027',
      ].join('\n')
    )
  })

  it('formats customer preview with date, time, and default deadline', () => {
    const preview = formatRequestPreview({
      eventName: 'Hackathon',
      organization: 'ACM',
      eventDateIso: '2026-12-25',
      eventTime: '10:00',
      location: 'C2',
      photographersNeeded: 2,
      reward: 'Pizza',
    })
    expect(preview).toContain('25 Dec 2026 | 10:00')
    expect(preview).toContain('⏳ Default deadline: 8 Jan 2027')
  })

  it('formats customer status notification messages with escaped HTML', () => {
    const taken = formatCustomerTakenMessage(sampleRequest, [
      '@delayrium',
      '@alikhan',
    ])
    expect(taken).toContain('Request #42 is Taken')
    expect(taken).toContain('Winter &lt;Gala&gt; &amp; Awards')
    expect(taken).toContain('@delayrium')
    expect(taken).toContain('@alikhan')

    const completed = formatCustomerCompletedMessage(sampleRequest)
    expect(completed).toContain('Request #42 is Completed')
    expect(completed).toContain('Winter &lt;Gala&gt; &amp; Awards')

    const rejected = formatCustomerRejectedMessage(
      sampleRequest,
      'No photographers available <weekend>'
    )
    expect(rejected).toContain('Request #42 was Rejected')
    expect(rejected).toContain(
      'Reason: No photographers available &lt;weekend&gt;'
    )

    const reopened = formatCustomerReopenedMessage(sampleRequest)
    expect(reopened).toContain('Request #42 was Reopened')
    expect(reopened).toContain('Winter &lt;Gala&gt; &amp; Awards')
  })
})
