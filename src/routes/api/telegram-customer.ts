import { createFileRoute } from '@tanstack/react-router'
import { TelegramAPI } from '@/lib/telegram/api'
import type { CustomerBotContext } from '@/lib/telegram/customer/context'
import { routeCustomerUpdate } from '@/lib/telegram/customer/router'
import { receiveTelegramWebhook } from '@/lib/telegram/webhook'

export const Route = createFileRoute('/api/telegram-customer')({
  server: {
    handlers: {
      async POST({ request }) {
        try {
          const { env } = await import('cloudflare:workers')

          const checked = await receiveTelegramWebhook({
            request,
            expectedSecret: env.TELEGRAM_CUSTOMER_WEBHOOK_SECRET,
            secretName: 'TELEGRAM_CUSTOMER_WEBHOOK_SECRET',
            rateLimitBinding: 'rl_telegram_customer_webhook',
            shouldDrop: (update) => {
              if (update.message) {
                return update.message.chat.type !== 'private'
              }
              if (update.callback_query) {
                return update.callback_query.message?.chat.type !== 'private'
              }
              return true
            },
          })

          if (!checked.ok) return checked.response

          const token = env.TELEGRAM_CUSTOMER_BOT_TOKEN
          if (!token) {
            console.error(
              'TELEGRAM_CUSTOMER_BOT_TOKEN is not configured; rejecting webhook'
            )
            return new Response('Misconfigured', { status: 500 })
          }

          const { requestDryRun } = await import('@/lib/requests/notifications')
          if (requestDryRun(env)) return new Response('OK', { status: 200 })
          const { update } = checked
          const actor = update.callback_query?.from ?? update.message?.from
          const updateChat =
            update.callback_query?.message?.chat ?? update.message?.chat
          if (
            !actor ||
            actor.is_bot ||
            !Number.isSafeInteger(update.update_id) ||
            !Number.isSafeInteger(actor.id) ||
            (updateChat?.type === 'private' && updateChat.id !== actor.id)
          )
            return new Response('OK', { status: 200 })
          const { db } = await import('@/db')
          const { processTelegramUpdate } =
            await import('@/lib/telegram/request-state')
          await processTelegramUpdate(
            db(env.meriksirat_d1),
            'customer',
            String(actor.id),
            update.update_id,
            async () => {
              const telegram = new TelegramAPI(token)
              const message = update.message
              const callbackQuery = update.callback_query
              const chat = message?.chat ?? callbackQuery?.message?.chat
              const from = message?.from ?? callbackQuery?.from

              const ctx: CustomerBotContext = {
                update,
                env,
                telegram,
                message,
                callbackQuery,
                chat,
                from,
                reply: async (
                  text: string,
                  extra?: Record<string, unknown>
                ) => {
                  if (chat) {
                    return await telegram.sendMessage(chat.id, text, extra)
                  }
                },
              }

              await routeCustomerUpdate(ctx)

              return
            }
          )
          return new Response('OK', { status: 200 })
        } catch (error) {
          const { TelegramUpdateBusy } =
            await import('@/lib/telegram/request-state')
          if (error instanceof TelegramUpdateBusy)
            return new Response('Try again', { status: 503 })
          console.error('Customer webhook error:', {
            error: error instanceof Error ? error.message : String(error),
            stack: error instanceof Error ? error.stack : undefined,
          })

          return new Response('Internal Server Error', { status: 500 })
        }
      },
    },
  },
})
