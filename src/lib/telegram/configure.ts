/**
 * Telegram Bot Configuration
 *
 * Keeps the bot's command list in sync. It runs once per deploy: the hourly
 * cron compares the deployed Worker version id with a stored marker and only calls
 * Telegram when they differ. The ☰ menu button is managed via BotFather — the
 * API cannot remove it, only swap it for a commands or web_app button, so it
 * is deliberately not touched here.
 */

import { readState, writeState } from '@/lib/app-state'
import { takeIfBudgeted, type Budget } from '@/lib/cron/budget'
import { TelegramAPI } from './api'

const DEPLOY_MARKER_KEY = 'telegram-bot:configured-version'

export async function configureTelegramBot(
  env: {
    TELEGRAM_MEMBER_BOT_TOKEN?: string
    TELEGRAM_CUSTOMER_BOT_TOKEN?: string
  },
  budget?: Budget
): Promise<void> {
  if (env.TELEGRAM_MEMBER_BOT_TOKEN && takeIfBudgeted(budget, 1)) {
    const memberBot = new TelegramAPI(env.TELEGRAM_MEMBER_BOT_TOKEN)
    await memberBot.setMyCommands([
      { command: 'start', description: 'Open the main menu' },
    ])
  }

  if (env.TELEGRAM_CUSTOMER_BOT_TOKEN && takeIfBudgeted(budget, 1)) {
    const customerBot = new TelegramAPI(env.TELEGRAM_CUSTOMER_BOT_TOKEN)
    await customerBot.setMyCommands([
      { command: 'start', description: 'Open the main menu' },
      { command: 'cancel', description: 'Cancel current action' },
    ])
  }
}

export interface MarkerStore {
  get: (key: string) => Promise<string | null>
  put: (key: string, value: string) => Promise<void>
}

const stateMarkers: MarkerStore = {
  get: readState,
  put: (key, value) => writeState(key, value, null),
}

export async function configureTelegramBotOncePerDeploy(
  env: {
    TELEGRAM_MEMBER_BOT_TOKEN?: string
    TELEGRAM_CUSTOMER_BOT_TOKEN?: string
    CF_VERSION_METADATA?: { id: string }
  },
  budget?: Budget,
  markers: MarkerStore = stateMarkers
): Promise<void> {
  const needed =
    (env.TELEGRAM_MEMBER_BOT_TOKEN ? 1 : 0) +
    (env.TELEGRAM_CUSTOMER_BOT_TOKEN ? 1 : 0)
  if (needed === 0) return
  const version = env.CF_VERSION_METADATA?.id ?? 'unversioned'
  if ((await markers.get(DEPLOY_MARKER_KEY)) === version) return
  if (budget && !budget.canAfford(needed)) return

  await configureTelegramBot(env, budget)
  await markers.put(DEPLOY_MARKER_KEY, version)
  console.log(`[cron] configured Telegram bot for version ${version}`)
}
