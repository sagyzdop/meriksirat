/**
 * Telegram Types and Constants
 *
 * Shared types and constants used across telegram functionality.
 * This file is safe for both client and server-side imports.
 */

// ============================================================================
// TELEGRAM BOT API TYPES
// Based on https://core.telegram.org/bots/api
// ============================================================================

export interface Update {
  update_id: number
  message?: Message
  callback_query?: CallbackQuery
}

export interface CallbackQuery {
  id: string
  from: User
  message?: Message
  data?: string
}

export interface InlineKeyboardButton {
  text: string
  callback_data?: string
  url?: string
}

export interface InlineKeyboardMarkup {
  inline_keyboard: InlineKeyboardButton[][]
}

export interface MediaFile {
  file_id: string
  file_unique_id: string
  file_name?: string
  mime_type?: string
  file_size?: number
}

export interface TelegramFile {
  file_id: string
  file_unique_id: string
  file_size?: number
  file_path?: string
}

export interface Message {
  message_id: number
  from?: User
  chat: Chat
  date: number
  text?: string
  caption?: string
  reply_to_message?: Message
  photo?: PhotoSize[]
  document?: MediaFile
  video?: MediaFile
  audio?: MediaFile
  voice?: MediaFile
  video_note?: MediaFile
  animation?: MediaFile
  sticker?: MediaFile & { emoji?: string }
}

export interface User {
  id: number
  is_bot: boolean
  first_name: string
  last_name?: string
  username?: string
}

export interface Chat {
  id: number
  type: 'private' | 'group' | 'supergroup' | 'channel'
  title?: string
  username?: string
  first_name?: string
  last_name?: string
}

export interface PhotoSize {
  file_id: string
  file_unique_id: string
  width: number
  height: number
  file_size?: number
}

// ============================================================================
// APPLICATION TYPES
// ============================================================================

/**
 * Booking status constants
 */
export const BOOKING_STATUS = {
  BOOKED: 'booked',
  ACTIVE: 'active',
  RETURNED: 'returned',
  CANCELLED: 'cancelled',
  OVERDUE: 'overdue',
  PARTIALLY_RETURNED: 'partially_returned',
} as const

/**
 * Session data structure for KV storage
 */
export interface SessionData {
  step?:
    | 'awaiting_booking_selection'
    | 'awaiting_item_selection'
    | 'awaiting_photo'
    | 'awaiting_start_selection'
    | 'awaiting_start_confirm'
    | 'awaiting_cancel_selection'
    | 'awaiting_cancel_items'
    | 'awaiting_cancel_confirm'
    | 'awaiting_swap_username'
  userId?: string
  activeBookingIds?: number[]
  selectedBookingIds?: number[]
  selectedItemIds?: number[]
  startBookingId?: number
  cancelBookingId?: number
  pendingCancelItemIds?: number[]
  swapSlotId?: number
  swapAssignmentId?: number
  createdAt?: number
}
