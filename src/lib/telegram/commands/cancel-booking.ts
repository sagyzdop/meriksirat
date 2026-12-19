/**
 * Telegram Cancel Booking Command
 *
 * Handles /cancel_booking - per-item or per-booking (all items) cancellation
 * of upcoming bookings. Cancellation is only allowed for items still in the
 * `booked` status (equipment that was never picked up). Once a booking has
 * been started (items `active`/`overdue`) the equipment must be returned
 * through the return flow instead.
 *
 * The flow is nested, matching the return flow: the user first picks a
 * booking, then individual items or all of them. Driven by reply-keyboard
 * buttons whose labels carry the booking id or a numbered item index.
 */

import type { BotContext } from '../context'
import { db } from '@/db'
import { eq, and, inArray } from 'drizzle-orm'
import { booking, bookingItem } from '@/db/schema'
import { setSession } from '../session'
import {
  requireLinkedUser,
  replyKeyboard,
  chunkButtonRows,
} from '../server-utils'
import { BOOKING_STATUS } from '../types'
import { logBookingActivityById } from '../logging'
import { cancelBookingItems } from '@/lib/booking/booking-items'
import { BACK_TO_MENU, backToMenuMarkup } from '../menu'
import { fetchUserBookings, fetchBookingItems } from '../booking-queries'

export const CANCELLABLE_STATUSES = [BOOKING_STATUS.BOOKED]

/**
 * Cancels the given set of booking items, reusing the shared per-item
 * cancellation logic (recompute parent statuses, log activity, delete gcal
 * events). Only items still in the `booked` status can be cancelled, re-checked
 * here so a stale selection cannot cancel picked-up equipment.
 */
export async function cancelItems(
  ctx: BotContext,
  userId: string,
  itemIds: number[]
): Promise<{ ok: boolean; message: string }> {
  if (itemIds.length === 0) {
    return { ok: false, message: 'No cancellable items found.' }
  }

  const database = db(ctx.env.meriksirat_d1 as D1Database)

  // Verify ownership and keep only the caller's items
  const ownedRows = await database
    .select({ id: bookingItem.id, status: bookingItem.status })
    .from(bookingItem)
    .innerJoin(booking, eq(bookingItem.bookingId, booking.id))
    .where(and(inArray(bookingItem.id, itemIds), eq(booking.userId, userId)))

  if (ownedRows.length === 0) {
    return { ok: false, message: 'Item not found.' }
  }

  const bookedRows = ownedRows.filter((r) => r.status === BOOKING_STATUS.BOOKED)

  if (bookedRows.length === 0) {
    return {
      ok: false,
      message:
        'This item has already been picked up and can only be cancelled while it is still booked. Use the Return Equipment flow instead.',
    }
  }

  const result = await cancelBookingItems(
    database,
    bookedRows.map((r) => r.id)
  )

  if (result.updated.length === 0) {
    return {
      ok: false,
      message: 'The selected items are already cancelled or returned.',
    }
  }

  for (const bookingId of result.touchedBookings) {
    try {
      await logBookingActivityById(bookingId, 'cancelled')
    } catch (logError) {
      console.error('Failed to log item cancellation:', logError)
    }
  }

  const names = result.updated.map((it) => it.equipmentName).join(', ')
  const bookingsStr = [...result.touchedBookings]
    .sort((a, b) => a - b)
    .map((b) => `#${b}`)
    .join(', ')

  return {
    ok: true,
    message: `Cancelled ${names} (booking ${bookingsStr}).`,
  }
}

/**
 * Renders the "select which booking to cancel" list as a reply keyboard.
 */
export async function renderCancelBookingList(ctx: BotContext): Promise<void> {
  const linked = await requireLinkedUser(ctx)
  if (!linked) return
  const { chatId, userId } = linked

  const bookings = await fetchUserBookings(ctx, userId, CANCELLABLE_STATUSES)

  if (bookings.length === 0) {
    await ctx.reply(
      'You have no upcoming bookings to cancel.',
      backToMenuMarkup()
    )
    return
  }

  await setSession(chatId, {
    step: 'awaiting_cancel_selection',
    userId,
    activeBookingIds: bookings.map((b) => b.id),
    createdAt: Date.now(),
  })

  const buttons = bookings.map(
    (b) =>
      `Booking #${b.id} — ${b.items.map((it) => it.equipmentName).join(', ')}`
  )
  buttons.push(BACK_TO_MENU)

  await ctx.reply('Select which booking to cancel:', replyKeyboard(buttons))
}

/**
 * Renders the "select item(s) to cancel" list for a single booking as a reply
 * keyboard of numbered item labels.
 */
export async function renderCancelBookingItems(
  ctx: BotContext,
  bookingId: number
): Promise<void> {
  const linked = await requireLinkedUser(ctx)
  if (!linked) return

  const items = await fetchBookingItems(
    ctx,
    linked.userId,
    bookingId,
    CANCELLABLE_STATUSES
  )

  if (items.length === 0) {
    await ctx.reply(
      `Booking #${bookingId} has no cancellable items left.`,
      backToMenuMarkup()
    )
    return
  }

  const messageLines: string[] = [
    `Booking #${bookingId}`,
    ...items.map((it, index) => `  ${index + 1}. ${it.equipmentName}`),
    '',
    'Send the number of the item you want to cancel:',
  ]

  const itemButtons = items.map((_, index) => String(index + 1))
  const rows = [
    ...chunkButtonRows(itemButtons, 4),
    [`Cancel All Items (${items.length})`],
    ['⬅️ Back to bookings', BACK_TO_MENU],
  ]

  await ctx.reply(messageLines.join('\n'), replyKeyboard(rows))
}
