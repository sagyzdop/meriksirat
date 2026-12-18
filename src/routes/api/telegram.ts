import { createFileRoute } from '@tanstack/react-router'
import type { BotContext } from '@/lib/telegram/context'
import { TelegramAPI } from '@/lib/telegram/api'
import { routeMessage } from '@/lib/telegram/commands/text-router'
import { handleMemberCallback } from '@/lib/telegram/member/callbacks'
import { handleApplicationsGroupReply } from '@/lib/telegram/relay'
import { receiveTelegramWebhook } from '@/lib/telegram/webhook'

export const Route = createFileRoute('/api/telegram')({
  server: {
    handlers: {
      async POST({ request }) {
        try {
          const { env } = await import('cloudflare:workers')
          const applicationsChatId = env.TELEGRAM_APPLICATIONS_CHAT_ID
            ? String(env.TELEGRAM_APPLICATIONS_CHAT_ID)
            : null

          const checked = await receiveTelegramWebhook({
            request,
            expectedSecret: env.TELEGRAM_MEMBER_WEBHOOK_SECRET,
            secretName: 'TELEGRAM_MEMBER_WEBHOOK_SECRET',
            rateLimitBinding: 'rl_telegram_webhook',
            shouldDrop: (update) => {
              if (update.callback_query) {
                const chat = update.callback_query.message?.chat
                if (!chat) return true
                if (chat.type === 'private') return false
                return !(
                  applicationsChatId !== null &&
                  String(chat.id) === applicationsChatId
                )
              }

              const message = update.message
              if (!message) return true
              if (message.chat.type === 'private') return false
              const isApplicationsReply =
                applicationsChatId !== null &&
                String(message.chat.id) === applicationsChatId &&
                Boolean(message.reply_to_message) &&
                !message.from?.is_bot
              return !isApplicationsReply
            },
          })

          if (!checked.ok) return checked.response

          const { update } = checked
          const telegram = new TelegramAPI(env.TELEGRAM_MEMBER_BOT_TOKEN)
          const message = update.message
          const callbackQuery = update.callback_query

          if (callbackQuery) {
            const ctx: BotContext = {
              update,
              env,
              telegram,
              callbackQuery,
              message: callbackQuery.message,
              chat: callbackQuery.message?.chat,
              from: callbackQuery.from,
              reply: async (text: string, extra?: Record<string, unknown>) => {
                const targetChatId =
                  callbackQuery.message?.chat.id ?? callbackQuery.from.id
                return await telegram.sendMessage(targetChatId, text, extra)
              },
            }
            await handleMemberCallback(ctx)
            return new Response('OK', { status: 200 })
          }

          if (
            message &&
            message.chat.type !== 'private' &&
            applicationsChatId !== null &&
            String(message.chat.id) === applicationsChatId
          ) {
            await handleApplicationsGroupReply({
              env,
              message,
              memberApi: telegram,
            })
            return new Response('OK', { status: 200 })
          }

          const ctx: BotContext = {
            update,
            env,
            telegram,
            message,
            chat: message?.chat,
            from: message?.from,
            reply: async (text: string, extra?: Record<string, unknown>) => {
              if (message) {
                return await telegram.sendMessage(message.chat.id, text, extra)
              }
            },
          }

          await routeMessage(ctx)

          return new Response('OK', { status: 200 })
        } catch (error) {
          console.error('Webhook error:', {
            error: error instanceof Error ? error.message : String(error),
            stack: error instanceof Error ? error.stack : undefined,
          })

          return new Response('Internal Server Error', { status: 500 })
        }
      },
    },
  },
})
