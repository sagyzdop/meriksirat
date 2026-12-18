import { replyKeyboard } from '../server-utils'

export const CUSTOMER_MENU_NEW_REQUEST = '📸 New Request'
export const CUSTOMER_MENU_MY_REQUESTS = '📋 My Requests'
export const CUSTOMER_MENU_CONTACT = '💬 Contact NU Image'
export const CUSTOMER_BACK_TO_MENU = '🏠 Main Menu'
export const CUSTOMER_STEP_BACK = '⬅️ Back'
export const CUSTOMER_STEP_CANCEL = '❌ Cancel'
export const CUSTOMER_SUBMIT_REQUEST = '✅ Submit Request'
export const CUSTOMER_START_OVER = '✏️ Start Over'

export const CUSTOMER_WELCOME_TEXT = [
  '<b>📸 NU Image Photography Requests</b>',
  '',
  'Select an option below to submit a photography request, view or cancel your requests, or contact the NU Image team.',
].join('\n')

export function customerMainMenuMarkup() {
  return replyKeyboard([
    [CUSTOMER_MENU_NEW_REQUEST],
    [CUSTOMER_MENU_MY_REQUESTS, CUSTOMER_MENU_CONTACT],
  ])
}

export function customerBackToMenuMarkup() {
  return replyKeyboard([[CUSTOMER_BACK_TO_MENU]])
}

export function customerFormStepMarkup(quickRows: string[][] = []) {
  return replyKeyboard([
    ...quickRows,
    [CUSTOMER_STEP_BACK, CUSTOMER_STEP_CANCEL],
  ])
}

export function customerFormConfirmMarkup() {
  return replyKeyboard([
    [CUSTOMER_SUBMIT_REQUEST],
    [CUSTOMER_START_OVER, CUSTOMER_STEP_CANCEL],
  ])
}
