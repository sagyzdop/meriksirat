import {
  readCustomerRoute,
  relayCustomerMessageToGroup,
  type RelayContentResult,
} from '../relay'
import type { CustomerBotContext } from './context'
import { handleFormStep, startRequestForm } from './form'
import {
  CUSTOMER_BACK_TO_MENU,
  CUSTOMER_MENU_CONTACT,
  CUSTOMER_MENU_MY_REQUESTS,
  CUSTOMER_MENU_NEW_REQUEST,
  CUSTOMER_WELCOME_TEXT,
  customerBackToMenuMarkup,
  customerMainMenuMarkup,
} from './menu'
import { handleMyRequestsCallback, showMyRequests } from './my-requests'
import {
  clearCustomerSession,
  getCustomerSession,
  setCustomerSession,
} from './session'

async function sendMainMenu(ctx: CustomerBotContext): Promise<void> {
  await ctx.reply(CUSTOMER_WELCOME_TEXT, {
    parse_mode: 'HTML',
    ...customerMainMenuMarkup(),
  })
}

async function replyRelayResult(
  ctx: CustomerBotContext,
  result: RelayContentResult,
  inContactMode: boolean
): Promise<void> {
  const markup = inContactMode
    ? customerBackToMenuMarkup()
    : customerMainMenuMarkup()

  if (result.ok) {
    await ctx.reply(
      inContactMode
        ? '✅ Your message has been sent to NU Image. You may send another message or select 🏠 Main Menu when finished.'
        : '✅ Your reply has been sent to NU Image.',
      markup
    )
    return
  }

  const errorText =
    result.reason === 'too_large'
      ? 'File is too large to forward (Telegram bot limit is 20 MB).'
      : result.reason === 'unconfigured'
        ? 'Messaging is temporarily unavailable. Please try again later.'
        : 'That message type cannot be forwarded. Please send text, a photo, or a file.'

  await ctx.reply(errorText, markup)
}

export async function routeCustomerUpdate(
  ctx: CustomerBotContext
): Promise<void> {
  if (ctx.callbackQuery) {
    const data = ctx.callbackQuery.data ?? ''
    const handled = await handleMyRequestsCallback(ctx, data)
    if (!handled) {
      await ctx.telegram
        .answerCallbackQuery(ctx.callbackQuery.id)
        .catch(() => {})
    }
    return
  }

  const message = ctx.message
  const chat = ctx.chat
  if (!message || !chat) return

  const chatId = String(chat.id)
  const text = (message.text ?? '').trim()

  if (text.startsWith('/start')) {
    await clearCustomerSession(chatId)
    await sendMainMenu(ctx)
    return
  }

  if (
    text.startsWith('/cancel') ||
    text === CUSTOMER_BACK_TO_MENU ||
    text === 'Main Menu'
  ) {
    await clearCustomerSession(chatId)
    await sendMainMenu(ctx)
    return
  }

  if (text === CUSTOMER_MENU_NEW_REQUEST || text === 'New Request') {
    await startRequestForm(ctx)
    return
  }

  if (text === CUSTOMER_MENU_MY_REQUESTS || text === 'My Requests') {
    await clearCustomerSession(chatId)
    await showMyRequests(ctx, 0)
    return
  }

  if (text === CUSTOMER_MENU_CONTACT || text === 'Contact NU Image') {
    await setCustomerSession(chatId, { step: 'contact_nu_image' })
    await ctx.reply(
      [
        '<b>💬 Contact NU Image</b>',
        '',
        'Send your message (text, photo, or file) and we will forward it to our team. Select <b>🏠 Main Menu</b> when finished.',
      ].join('\n'),
      { parse_mode: 'HTML', ...customerBackToMenuMarkup() }
    )
    return
  }

  if (message.reply_to_message) {
    const route = await readCustomerRoute(
      chatId,
      message.reply_to_message.message_id
    )
    if (route) {
      const result = await relayCustomerMessageToGroup({
        env: ctx.env,
        message,
        requestId: route.requestId,
        replyToGroupMessageId: route.groupMessageId,
      })
      const session = await getCustomerSession(chatId)
      await replyRelayResult(ctx, result, session?.step === 'contact_nu_image')
      return
    }
  }

  const session = await getCustomerSession(chatId)
  if (!session) {
    await sendMainMenu(ctx)
    return
  }

  if (session.step === 'contact_nu_image') {
    const result = await relayCustomerMessageToGroup({
      env: ctx.env,
      message,
      requestId: session.contactRequestId,
      replyToGroupMessageId: session.contactGroupMessageId,
    })
    await setCustomerSession(chatId, session)
    await replyRelayResult(ctx, result, true)
    return
  }

  await handleFormStep(ctx, session)
}
