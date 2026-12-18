# Two Telegram bots share one Worker, D1 database and Bot API client

> **Draft** — proposed for review in [#43](https://github.com/sagyzdop/meriksirat/issues/43).

Photography requests move from the standalone Python polling bot to the existing
Cloudflare Worker ([ADR-0001](0001-run-on-cloudflare-workers.md)) as two
separate webhooks: a new **customer bot** (`/api/telegram-customer`, replacing
LivegramBot on `@NUimageBot`) for submitting, viewing, cancelling and discussing
requests, and the existing **member bot** (`/api/telegram`) extended for the
applications group, `Take` callbacks, assignments, swaps and notifications.
Board work moves to the website. Splitting the bots gives every Telegram user —
including club members — the same client menu without mixing external and
internal commands.

Both webhooks share one verification/rate-limit helper and one `TelegramAPI`
class (`src/lib/telegram/api.ts`), plus `app_state` conversation sessions
([ADR-0022](0022-caches-and-flow-state-in-d1.md)). On `/api/telegram`,
`callback_query` and group replies in `TELEGRAM_APPLICATIONS_CHAT_ID` are
accepted; unrelated group messages are still dropped before D1. Pressing `Take`
uses a conditional D1 `INSERT` guarded by the active assignment count and a
partial unique index
`UNIQUE(request_id, photographer_user_id) WHERE status = 'assigned'` so
concurrent taps across isolates cannot overbook while still allowing a previously replaced photographer to be assigned back later. Peer
swap offers stay inline on `request_assignment` (`replacement_to_user_id`,
`replacement_requested_at`) rather than in a separate table, enforcing at most
one pending swap per assignment.

Because Telegram forbids forwarding or copying messages across two different
bots, two-way customer ↔ club messaging relays through the Worker using
expiring `app_state` keys
(`msg-route:{member|customer}:{chatId}:{messageId}` -> `{ requestId }`, 90-day
TTL) to map relayed message IDs back to `request_id`; Telegram itself already
holds the full chat history, so no `request_message` table is needed. Media
relays download and re-upload through the Worker, trading a single
`copyMessage` call for clean bot separation within Telegram's 20 MB bot limit.
Exact routes, modules and secrets live in
[requests-bot-overview.md](../requests-bot-overview.md).
