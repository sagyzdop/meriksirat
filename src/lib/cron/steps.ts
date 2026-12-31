import type { Budget } from './budget'
import type { CronStepName } from './schedule'

export interface CronWorkerEnv {
  meriksirat_d1: D1Database
  meriksirat_r2: R2Bucket
  TELEGRAM_MEMBER_BOT_TOKEN?: string
  TELEGRAM_CUSTOMER_BOT_TOKEN?: string
  TELEGRAM_CLUB_CHANNEL_ID?: string
  BETTER_AUTH_URL?: string
  CF_VERSION_METADATA?: { id: string }
  DEV?: string
}

export type CronStepFn = (
  env: CronWorkerEnv,
  budget: Budget
) => Promise<unknown>

export const CRON_STEPS: Record<CronStepName, () => Promise<CronStepFn>> = {
  cancelUnstartedBookings: () =>
    import('@/lib/booking/cron').then((m) => m.cancelUnstartedBookings),
  updateOverdueBookings: () =>
    import('@/lib/booking/cron').then((m) => m.updateOverdueBookings),
  sendBookingReminders: () =>
    import('@/lib/booking/cron').then((m) => m.sendBookingReminders),
  checkFlamekeeperHealth: () =>
    import('@/lib/pool/health-server').then((m) => m.runFlamekeeperHealth),
  maintainPool: () =>
    import('@/lib/pool/server').then((m) => m.runPoolMaintenance),
  drainFlamekeepers: () =>
    import('@/lib/pool/drain-cron').then((m) => m.runDrainMaintenance),
  finishBans: () =>
    import('@/lib/pool/ban-server').then((m) => m.runBanMaintenance),
  deleteScheduledAlbums: () =>
    import('@/lib/albums/scheduled-deletion').then(
      (m) => m.runScheduledDeletion
    ),
  checkBufferUsage: () =>
    import('@/lib/buffer/usage-server').then((m) => m.runBufferUsageCheck),
  switchBuffer: () =>
    import('@/lib/buffer/switch-server').then((m) => m.runBufferSwitchStep),
  closeExpiredUntakenRequests: () =>
    import('@/lib/requests/cron').then((m) => m.closeExpiredUntakenRequests),
  sendRequestDeadlineReminders: () =>
    import('@/lib/requests/cron').then((m) => m.sendRequestDeadlineReminders),
  reconcileAlbums: () =>
    import('@/lib/albums/reconcile-cron').then((m) => m.runAlbumReconcile),
  graduateFlamekeepers: () =>
    import('@/lib/pool/graduation-server').then(
      (m) => m.runGraduationMaintenance
    ),
}

export const ALL_CRON_STEPS = Object.keys(CRON_STEPS) as CronStepName[]

export function isCronStepName(value: unknown): value is CronStepName {
  return typeof value === 'string' && Object.hasOwn(CRON_STEPS, value)
}

export function isDevCronTriggerAllowed(env: { DEV?: string }): boolean {
  return env.DEV === 'true'
}

export async function runCronStep(
  name: CronStepName,
  env: CronWorkerEnv,
  budget: Budget
): Promise<unknown> {
  const fn = await CRON_STEPS[name]()
  return await fn(env, budget)
}
