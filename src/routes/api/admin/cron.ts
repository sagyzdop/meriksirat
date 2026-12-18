import { createFileRoute } from '@tanstack/react-router'
import { checkAdminPermission } from '@/lib/admin/server'
import { createBudget } from '@/lib/cron/budget'
import { planScheduledRun } from '@/lib/cron/schedule'
import {
  ALL_CRON_STEPS,
  isCronStepName,
  isDevCronTriggerAllowed,
  runCronStep,
  type CronWorkerEnv,
} from '@/lib/cron/steps'
import { UserError } from '@/lib/user-error'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

export const Route = createFileRoute('/api/admin/cron')({
  server: {
    handlers: {
      async POST({ request }) {
        const { env } = await import('cloudflare:workers')
        const cronEnv = env as unknown as CronWorkerEnv

        if (!isDevCronTriggerAllowed(cronEnv)) {
          return jsonResponse(
            { error: 'Cron trigger route is disabled in production.' },
            403
          )
        }

        try {
          await checkAdminPermission(request.headers, ['admin'])
        } catch (error) {
          const message =
            error instanceof UserError ? error.message : 'Unauthorized'
          const status = message.toLowerCase().includes('no session')
            ? 401
            : 403
          return jsonResponse({ error: message }, status)
        }

        let payload: { step?: unknown; cron?: unknown; now?: unknown }
        try {
          payload = (await request.json()) as {
            step?: unknown
            cron?: unknown
            now?: unknown
          }
        } catch {
          return jsonResponse({ error: 'Invalid JSON body.' }, 400)
        }

        let nowOverride: Date | undefined
        if (payload.now !== undefined && payload.now !== null) {
          if (typeof payload.now !== 'string') {
            return jsonResponse(
              { error: '"now" must be an ISO date string.' },
              400
            )
          }
          const parsed = new Date(payload.now)
          if (Number.isNaN(parsed.getTime())) {
            return jsonResponse(
              { error: `Invalid "now" timestamp: "${payload.now}".` },
              400
            )
          }
          nowOverride = parsed
        }

        if (payload.step !== undefined) {
          if (!isCronStepName(payload.step)) {
            return jsonResponse(
              {
                error: 'Unknown cron step.',
                validSteps: ALL_CRON_STEPS,
              },
              400
            )
          }

          const budget = createBudget()
          try {
            const result = await runCronStep(
              payload.step,
              cronEnv,
              budget,
              nowOverride
            )
            return jsonResponse({
              ok: true,
              step: payload.step,
              now: nowOverride?.toISOString() ?? null,
              budgetSpent: budget.spent(),
              budgetTotal: budget.total,
              result: result ?? null,
            })
          } catch (error) {
            console.error(`Error running cron step ${payload.step}:`, error)
            return jsonResponse(
              {
                error:
                  error instanceof Error ? error.message : 'Cron step failed.',
              },
              500
            )
          }
        }

        if (typeof payload.cron === 'string') {
          const plan = planScheduledRun(payload.cron)
          if (!plan) {
            return jsonResponse(
              { error: `Unknown cron schedule "${payload.cron}".` },
              400
            )
          }

          const results: Record<string, unknown> = {}
          for (const stepName of plan.steps) {
            try {
              results[stepName] =
                (await runCronStep(
                  stepName,
                  cronEnv,
                  plan.budget,
                  nowOverride
                )) ?? null
            } catch (error) {
              console.error(`Error in ${stepName}:`, error)
              results[stepName] = {
                error: error instanceof Error ? error.message : String(error),
              }
            }
          }

          return jsonResponse({
            ok: true,
            cron: payload.cron,
            now: nowOverride?.toISOString() ?? null,
            steps: plan.steps,
            budgetSpent: plan.budget.spent(),
            budgetTotal: plan.budget.total,
            results,
          })
        }

        return jsonResponse(
          {
            error: 'Provide either "step" or "cron" in request body.',
            validSteps: ALL_CRON_STEPS,
          },
          400
        )
      },
    },
  },
})
