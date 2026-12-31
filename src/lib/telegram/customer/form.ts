import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { photoRequest, user } from '@/db/schema'
import {
  formatRequestCard,
  formatRequestPreview,
  formatTelegramUserName,
  requestCardReplyMarkup,
} from '@/lib/requests/format'
import {
  computeDefaultDeadline,
  parseEventDate,
  parseEventName,
  parseEventTime,
  parseLocation,
  parseOrganization,
  parsePhotographersNeeded,
  parseReward,
} from '@/lib/requests/validation'
import { TelegramAPI } from '../api'
import { logRequestActivity } from '../logging'
import { saveMemberRoute } from '../relay'
import type { CustomerBotContext } from './context'
import {
  CUSTOMER_START_OVER,
  CUSTOMER_STEP_BACK,
  CUSTOMER_STEP_CANCEL,
  CUSTOMER_SUBMIT_REQUEST,
  CUSTOMER_WELCOME_TEXT,
  customerFormConfirmMarkup,
  customerFormStepMarkup,
  customerMainMenuMarkup,
} from './menu'
import {
  clearCustomerSession,
  setCustomerSession,
  type CustomerFormDraft,
  type CustomerSessionData,
  type CustomerSessionStep,
} from './session'

const FORM_ORDER: readonly CustomerSessionStep[] = [
  'form_event_name',
  'form_organization',
  'form_event_date',
  'form_event_time',
  'form_location',
  'form_photographers',
  'form_reward',
  'form_confirm',
]

async function promptStep(
  ctx: CustomerBotContext,
  step: CustomerSessionStep,
  draft: CustomerFormDraft
): Promise<void> {
  switch (step) {
    case 'form_event_name':
      await ctx.reply(
        '<b>Step 1 of 7 — Event name</b>\n\nPlease enter the name of the event.',
        { parse_mode: 'HTML', ...customerFormStepMarkup() }
      )
      return
    case 'form_organization':
      await ctx.reply(
        '<b>Step 2 of 7 — Organization</b>\n\nPlease enter the hosting club, department, or organization.',
        { parse_mode: 'HTML', ...customerFormStepMarkup() }
      )
      return
    case 'form_event_date':
      await ctx.reply(
        '<b>Step 3 of 7 — Event date</b>\n\nPlease enter the date in <code>DD.MM.YYYY</code> or <code>YYYY-MM-DD</code> format (for example, <code>25.12.2026</code>).',
        { parse_mode: 'HTML', ...customerFormStepMarkup() }
      )
      return
    case 'form_event_time':
      await ctx.reply(
        '<b>Step 4 of 7 — Event time</b>\n\nPlease enter the start time or time range in 24-hour format (for example, <code>18:00</code> or <code>14:00–17:00</code>).',
        { parse_mode: 'HTML', ...customerFormStepMarkup() }
      )
      return
    case 'form_location':
      await ctx.reply(
        '<b>Step 5 of 7 — Location</b>\n\nPlease enter the event location.',
        { parse_mode: 'HTML', ...customerFormStepMarkup() }
      )
      return
    case 'form_photographers':
      await ctx.reply(
        '<b>Step 6 of 7 — Photographers needed</b>\n\nPlease select or enter the number of photographers required (1–10).',
        {
          parse_mode: 'HTML',
          ...customerFormStepMarkup([['1', '2', '3', '4']]),
        }
      )
      return
    case 'form_reward':
      await ctx.reply(
        '<b>Step 7 of 7 — Reward</b>\n\nPlease specify any reward or compensation for photographers (for example, None, Food / refreshments, or Certificates).',
        { parse_mode: 'HTML', ...customerFormStepMarkup() }
      )
      return
    case 'form_confirm': {
      if (
        !draft.eventName ||
        !draft.organization ||
        !draft.eventDateIso ||
        !draft.eventTime ||
        !draft.location ||
        !draft.photographersNeeded ||
        !draft.reward
      ) {
        await startRequestForm(ctx)
        return
      }
      await ctx.reply(
        formatRequestPreview({
          eventName: draft.eventName,
          organization: draft.organization,
          eventDateIso: draft.eventDateIso,
          eventTime: draft.eventTime,
          location: draft.location,
          photographersNeeded: draft.photographersNeeded,
          reward: draft.reward,
        }),
        { parse_mode: 'HTML', ...customerFormConfirmMarkup() }
      )
      return
    }
    default:
      return
  }
}

export async function startRequestForm(ctx: CustomerBotContext): Promise<void> {
  if (!ctx.chat) return
  const chatId = String(ctx.chat.id)
  const draft: CustomerFormDraft = {}
  await setCustomerSession(chatId, { step: 'form_event_name', draft })
  await promptStep(ctx, 'form_event_name', draft)
}

async function submitRequest(
  ctx: CustomerBotContext,
  draft: CustomerFormDraft
): Promise<void> {
  if (!ctx.chat) return
  const chatId = String(ctx.chat.id)

  if (
    !draft.eventName ||
    !draft.organization ||
    !draft.eventDateIso ||
    !draft.eventTime ||
    !draft.location ||
    !draft.photographersNeeded ||
    !draft.reward
  ) {
    await startRequestForm(ctx)
    return
  }

  const database = db(ctx.env.meriksirat_d1 as D1Database)
  const linkedUser = await database
    .select({ id: user.id })
    .from(user)
    .where(eq(user.telegramChatId, chatId))
    .limit(1)
    .then((rows) => rows[0])

  const eventDate = new Date(`${draft.eventDateIso}T00:00:00.000Z`)
  const defaultDeadline = computeDefaultDeadline(eventDate)
  const customerName = formatTelegramUserName(ctx.from)
  const customerTelegramUsername = ctx.from?.username ?? null

  const inserted = await database
    .insert(photoRequest)
    .values({
      customerTelegramChatId: chatId,
      customerTelegramUsername,
      customerName,
      customerUserId: linkedUser?.id ?? null,
      eventName: draft.eventName,
      organization: draft.organization,
      eventDate,
      eventTime: draft.eventTime,
      eventStartMinutes: draft.eventStartMinutes ?? null,
      eventEndMinutes: draft.eventEndMinutes ?? null,
      location: draft.location,
      photographersNeeded: draft.photographersNeeded,
      reward: draft.reward,
      defaultDeadline,
    })
    .returning()
    .get()

  const applicationsChatId = ctx.env.TELEGRAM_APPLICATIONS_CHAT_ID
  const memberToken = ctx.env.TELEGRAM_MEMBER_BOT_TOKEN

  if (applicationsChatId && memberToken) {
    try {
      const memberApi = new TelegramAPI(memberToken)
      const cardText = formatRequestCard(inserted, 'pending')
      const posted = await memberApi.sendMessage(applicationsChatId, cardText, {
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_markup: requestCardReplyMarkup(inserted.id, 'pending'),
      })

      await database
        .update(photoRequest)
        .set({
          groupChatId: String(applicationsChatId),
          groupMessageId: String(posted.message_id),
        })
        .where(eq(photoRequest.id, inserted.id))

      await saveMemberRoute(applicationsChatId, posted.message_id, {
        customerChatId: chatId,
        customerName,
        customerUsername: customerTelegramUsername ?? undefined,
        requestId: inserted.id,
      })
    } catch (error) {
      console.error('Failed to post request card to requests group:', {
        requestId: inserted.id,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  } else {
    console.warn(
      'Skipping requests group card post: TELEGRAM_APPLICATIONS_CHAT_ID or TELEGRAM_MEMBER_BOT_TOKEN is not configured'
    )
  }

  const cleanUsername = customerTelegramUsername?.replace(/^@/, '').trim()
  await logRequestActivity({
    requestId: inserted.id,
    eventName: inserted.eventName,
    organization: inserted.organization,
    action: 'created',
    actorName: cleanUsername
      ? `${customerName} (@${cleanUsername})`
      : customerName,
    details: [`Photographers needed: ${inserted.photographersNeeded}`],
  })

  await clearCustomerSession(chatId)
  await ctx.reply(
    [
      `✅ <b>Request #${inserted.id} submitted</b>`,
      '',
      'Your photography request has been sent to NU Image. You can check its status or cancel it at any time under <b>📋 My Requests</b>.',
    ].join('\n'),
    { parse_mode: 'HTML', ...customerMainMenuMarkup() }
  )
}

export async function handleFormStep(
  ctx: CustomerBotContext,
  session: CustomerSessionData
): Promise<void> {
  if (!ctx.chat) return
  const chatId = String(ctx.chat.id)
  const text = ctx.message?.text?.trim()

  if (!text) {
    await ctx.reply('Please send a text reply for this step.')
    return
  }

  if (text === CUSTOMER_STEP_CANCEL || text === 'Cancel') {
    await clearCustomerSession(chatId)
    await ctx.reply('Request creation cancelled.', customerMainMenuMarkup())
    return
  }

  const draft: CustomerFormDraft = { ...(session.draft ?? {}) }

  if (text === CUSTOMER_STEP_BACK || text === 'Back') {
    const idx = FORM_ORDER.indexOf(session.step)
    if (idx <= 0) {
      await clearCustomerSession(chatId)
      await ctx.reply(CUSTOMER_WELCOME_TEXT, {
        parse_mode: 'HTML',
        ...customerMainMenuMarkup(),
      })
      return
    }
    const prevStep = FORM_ORDER[idx - 1]
    await setCustomerSession(chatId, { step: prevStep, draft })
    await promptStep(ctx, prevStep, draft)
    return
  }

  switch (session.step) {
    case 'form_event_name': {
      const parsed = parseEventName(text)
      if (!parsed.ok) {
        await ctx.reply(parsed.error)
        return
      }
      draft.eventName = parsed.value
      await setCustomerSession(chatId, { step: 'form_organization', draft })
      await promptStep(ctx, 'form_organization', draft)
      return
    }

    case 'form_organization': {
      const parsed = parseOrganization(text)
      if (!parsed.ok) {
        await ctx.reply(parsed.error)
        return
      }
      draft.organization = parsed.value
      await setCustomerSession(chatId, { step: 'form_event_date', draft })
      await promptStep(ctx, 'form_event_date', draft)
      return
    }

    case 'form_event_date': {
      const parsed = parseEventDate(text)
      if (!parsed.ok) {
        await ctx.reply(parsed.error)
        return
      }
      draft.eventDateIso = parsed.value.iso
      await setCustomerSession(chatId, { step: 'form_event_time', draft })
      await promptStep(ctx, 'form_event_time', draft)
      return
    }

    case 'form_event_time': {
      const parsed = parseEventTime(text)
      if (!parsed.ok) {
        await ctx.reply(parsed.error)
        return
      }
      draft.eventTime = parsed.value.formatted
      draft.eventStartMinutes = parsed.value.startMinutes
      draft.eventEndMinutes = parsed.value.endMinutes
      await setCustomerSession(chatId, { step: 'form_location', draft })
      await promptStep(ctx, 'form_location', draft)
      return
    }

    case 'form_location': {
      const parsed = parseLocation(text)
      if (!parsed.ok) {
        await ctx.reply(parsed.error)
        return
      }
      draft.location = parsed.value
      await setCustomerSession(chatId, { step: 'form_photographers', draft })
      await promptStep(ctx, 'form_photographers', draft)
      return
    }

    case 'form_photographers': {
      const parsed = parsePhotographersNeeded(text)
      if (!parsed.ok) {
        await ctx.reply(parsed.error)
        return
      }
      draft.photographersNeeded = parsed.value
      await setCustomerSession(chatId, { step: 'form_reward', draft })
      await promptStep(ctx, 'form_reward', draft)
      return
    }

    case 'form_reward': {
      const parsed = parseReward(text)
      if (!parsed.ok) {
        await ctx.reply(parsed.error)
        return
      }
      draft.reward = parsed.value
      await setCustomerSession(chatId, { step: 'form_confirm', draft })
      await promptStep(ctx, 'form_confirm', draft)
      return
    }

    case 'form_confirm': {
      if (text === CUSTOMER_SUBMIT_REQUEST || text === 'Submit Request') {
        await submitRequest(ctx, draft)
        return
      }
      if (text === CUSTOMER_START_OVER || text === 'Start Over') {
        await startRequestForm(ctx)
        return
      }
      await ctx.reply(
        'Please select ✅ Submit Request, ✏️ Start Over, or ❌ Cancel.',
        customerFormConfirmMarkup()
      )
      return
    }

    default:
      return
  }
}
