import { clearBotSession, getBotSession, setBotSession } from '../session'

export type CustomerSessionStep =
  | 'form_event_name'
  | 'form_organization'
  | 'form_event_date'
  | 'form_event_time'
  | 'form_location'
  | 'form_photographers'
  | 'form_reward'
  | 'form_confirm'
  | 'contact_nu_image'

export interface CustomerFormDraft {
  eventName?: string
  organization?: string
  eventDateIso?: string
  eventTime?: string
  eventStartMinutes?: number
  eventEndMinutes?: number | null
  location?: string
  photographersNeeded?: number
  reward?: string
}

export interface CustomerSessionData {
  step: CustomerSessionStep
  draft?: CustomerFormDraft
  contactRequestId?: number
  contactGroupMessageId?: number
  createdAt?: number
}

const CUSTOMER_SESSION_PREFIX = 'customer-session'

export async function getCustomerSession(
  chatId: string
): Promise<CustomerSessionData | null> {
  return await getBotSession<CustomerSessionData>(
    CUSTOMER_SESSION_PREFIX,
    chatId
  )
}

export async function setCustomerSession(
  chatId: string,
  data: CustomerSessionData
): Promise<void> {
  await setBotSession(CUSTOMER_SESSION_PREFIX, chatId, data)
}

export async function clearCustomerSession(chatId: string): Promise<void> {
  await clearBotSession(CUSTOMER_SESSION_PREFIX, chatId)
}
