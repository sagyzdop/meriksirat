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

          if (!env.TELEGRAM_CUSTOMER_BOT_TOKEN) {
            console.error(
              'TELEGRAM_CUSTOMER_BOT_TOKEN is not configured; rejecting webhook'
            )
            return new Response('Misconfigured', { status: 500 })
          }

          const { update } = checked
          const telegram = new TelegramAPI(env.TELEGRAM_CUSTOMER_BOT_TOKEN)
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
            reply: async (text: string, extra?: Record<string, unknown>) => {
              if (chat) {
                return await telegram.sendMessage(chat.id, text, extra)
              }
            },
          }

          await routeCustomerUpdate(ctx)

          return new Response('OK', { status: 200 })
        } catch (error) {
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
