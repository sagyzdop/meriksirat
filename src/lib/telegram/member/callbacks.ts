import {
  cancelAssignmentSwap,
  respondToAssignmentSwap,
} from '@/lib/requests/swaps'
import { takePhotoRequestByTelegramChat } from '@/lib/requests/take'
import type { BotContext } from '../context'
import { backToMenuMarkup } from '../menu'
import { getLinkedUserId } from '../server-utils'
import { setSession } from '../session'
import {
  buildAssignmentDetailMessage,
  buildAssignmentsListMessage,
  fetchIncomingSwapOffers,
  fetchMemberActiveAssignments,
} from './assignments'

export async function handleMemberCallback(ctx: BotContext): Promise<void> {
  const cb = ctx.callbackQuery
  if (!cb) return

  const data = cb.data ?? ''
  const msg = cb.message
  const chatId = msg ? String(msg.chat.id) : String(cb.from.id)

  if (data.startsWith('take:')) {
    const requestId = Number.parseInt(data.slice('take:'.length), 10)
    if (!Number.isInteger(requestId)) {
      await ctx.telegram.answerCallbackQuery(cb.id, {
        text: 'Invalid request.',
        show_alert: true,
      })
      return
    }

    const result = await takePhotoRequestByTelegramChat(ctx.env, {
      requestId,
      telegramChatId: String(cb.from.id),
    })

    if (!result.ok) {
      await ctx.telegram.answerCallbackQuery(cb.id, {
        text: result.message,
        show_alert: true,
      })
      return
    }

    await ctx.telegram.answerCallbackQuery(cb.id, {
      text: `You took Request #${result.requestId} (${result.assignedCount}/${result.photographersNeeded})!`,
    })
    return
  }

  if (msg?.chat.type !== 'private') {
    await ctx.telegram.answerCallbackQuery(cb.id).catch(() => {})
    return
  }

  const userId = await getLinkedUserId(ctx, String(cb.from.id))
  if (!userId) {
    await ctx.telegram.answerCallbackQuery(cb.id, {
      text: 'Please link your account via /start first.',
      show_alert: true,
    })
    return
  }

  const d1 = ctx.env.meriksirat_d1 as D1Database

  if (data.startsWith('massign:')) {
    const parts = data.split(':')
    const action = parts[1]

    if (action === 'list') {
      const page = Number.parseInt(parts[2] ?? '0', 10) || 0
      const [active, incoming] = await Promise.all([
        fetchMemberActiveAssignments(d1, userId),
        fetchIncomingSwapOffers(d1, userId),
      ])
      const view = buildAssignmentsListMessage(active, incoming, page)
      await ctx.telegram
        .editMessageText(chatId, msg.message_id, view.text, {
          parse_mode: 'HTML',
          reply_markup: view.replyMarkup,
        })
        .catch(() => {})
      await ctx.telegram.answerCallbackQuery(cb.id)
      return
    }

    if (action === 'view') {
      const assignmentId = Number.parseInt(parts[2] ?? '', 10)
      const page = Number.parseInt(parts[3] ?? '0', 10) || 0
      const active = await fetchMemberActiveAssignments(d1, userId)
      const item = active.find((a) => a.id === assignmentId)
      if (!item) {
        await ctx.telegram.answerCallbackQuery(cb.id, {
          text: 'Assignment is no longer active.',
          show_alert: true,
        })
        return
      }
      const view = buildAssignmentDetailMessage(item, page)
      await ctx.telegram
        .editMessageText(chatId, msg.message_id, view.text, {
          parse_mode: 'HTML',
          reply_markup: view.replyMarkup,
        })
        .catch(() => {})
      await ctx.telegram.answerCallbackQuery(cb.id)
      return
    }

    if (action === 'swap') {
      const assignmentId = Number.parseInt(parts[2] ?? '', 10)
      const active = await fetchMemberActiveAssignments(d1, userId)
      const item = active.find((a) => a.id === assignmentId)
      if (!item) {
        await ctx.telegram.answerCallbackQuery(cb.id, {
          text: 'Assignment is no longer active.',
          show_alert: true,
        })
        return
      }
      if (item.replacementToUserId) {
        await ctx.telegram.answerCallbackQuery(cb.id, {
          text: 'A swap is already pending for this assignment.',
          show_alert: true,
        })
        return
      }

      await setSession(chatId, {
        step: 'awaiting_swap_username',
        userId,
        swapAssignmentId: item.id,
      })
      await ctx.telegram.answerCallbackQuery(cb.id)
      await ctx.telegram.sendMessage(
        chatId,
        `<b>🔄 Swap Photographer — Request #${item.requestId}</b>\n\nEnter the Telegram <code>@username</code> of the club member you want to swap with (or select <b>🏠 Main Menu</b> to cancel).`,
        { parse_mode: 'HTML', ...backToMenuMarkup() }
      )
      return
    }
  }

  if (data.startsWith('aswap:')) {
    const parts = data.split(':')
    const action = parts[1]
    const assignmentId = Number.parseInt(parts[2] ?? '', 10)

    if (!Number.isInteger(assignmentId)) {
      await ctx.telegram.answerCallbackQuery(cb.id, { text: 'Invalid swap.' })
      return
    }

    if (action === 'cancel') {
      const page = Number.parseInt(parts[3] ?? '0', 10) || 0
      const result = await cancelAssignmentSwap(ctx.env, {
        assignmentId,
        requesterUserId: userId,
      })
      await ctx.telegram.answerCallbackQuery(cb.id, {
        text: result.message,
        show_alert: !result.ok,
      })
      if (result.ok) {
        const active = await fetchMemberActiveAssignments(d1, userId)
        const item = active.find((a) => a.id === assignmentId)
        if (item) {
          const view = buildAssignmentDetailMessage(item, page)
          await ctx.telegram
            .editMessageText(chatId, msg.message_id, view.text, {
              parse_mode: 'HTML',
              reply_markup: view.replyMarkup,
            })
            .catch(() => {})
        }
      }
      return
    }

    if (action === 'accept' || action === 'decline') {
      const result = await respondToAssignmentSwap(ctx.env, {
        assignmentId,
        targetUserId: userId,
        accept: action === 'accept',
      })
      await ctx.telegram.answerCallbackQuery(cb.id, {
        text: result.message,
        show_alert: !result.ok,
      })
      await ctx.telegram
        .editMessageReplyMarkup(chatId, msg.message_id, { inline_keyboard: [] })
        .catch(() => {})
      if (result.ok) {
        await ctx.telegram.sendMessage(chatId, result.message).catch(() => {})
      }
      return
    }
  }

  await ctx.telegram.answerCallbackQuery(cb.id).catch(() => {})
}
