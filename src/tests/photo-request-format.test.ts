import { describe, expect, it } from 'vitest'
import {
  formatCustomerRequestDetail,
  formatRequestCard,
  formatRequestPreview,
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
  it('escapes HTML in request card and includes hashtag and client contact', () => {
    const html = formatRequestCard(sampleRequest, 'pending')
    expect(html).toContain('Photography Request #42')
    expect(html).toContain('Winter &lt;Gala&gt; &amp; Awards')
    expect(html).toContain('Aida &lt;NU&gt; (@aida_nu)')
    expect(html).toContain('0/2')
    expect(html).toContain('#request42')
  })

  it('includes Take button only while slots are open', () => {
    expect(requestCardReplyMarkup(42, 'pending').inline_keyboard).toEqual([
      [{ text: '📸 Take', callback_data: 'take:42' }],
    ])
    expect(
      requestCardReplyMarkup(42, 'partially_taken').inline_keyboard
    ).toEqual([[{ text: '📸 Take', callback_data: 'take:42' }]])
    expect(requestCardReplyMarkup(42, 'taken').inline_keyboard).toEqual([])
    expect(requestCardReplyMarkup(42, 'cancelled').inline_keyboard).toEqual([])
  })

  it('formats customer preview and detail', () => {
    const preview = formatRequestPreview({
      eventName: 'Hackathon',
      organization: 'ACM',
      eventDateIso: '2026-12-25',
      eventTime: '10:00',
      location: 'C2',
      photographersNeeded: 2,
      reward: 'Pizza',
    })
    expect(preview).toContain('25 Dec 2026')
    expect(preview).toContain('8 Jan 2027')

    const detail = formatCustomerRequestDetail(sampleRequest, 'cancelled')
    expect(detail).toContain('Request #42')
    expect(detail).toContain('Cancelled')
  })
})
