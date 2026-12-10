# Customers are Telegram contacts on requests, not user rows

> **Draft** — proposed for review in [#43](https://github.com/sagyzdop/meriksirat/issues/43).

Any Telegram user may submit photography requests through the customer bot
without an NU Google account. Meriksirat's `user` table stays exclusively for
Better Auth website accounts
([ADR-0014](0014-signup-is-nu-only-and-starts-with-drive.md)), with no separate
`members` table and no synthetic placeholder rows for Telegram-only clients.

Inserting email-less clients into `user` was rejected: Better Auth requires
`user.email NOT NULL UNIQUE`, and admin member lists, broadcasts, birthday syncs
and CSV exports all read `user`, so synthetic rows would leak clients into
member views and require account merging if a client later signed in with
Google.

Instead, `photo_request` stores `customer_telegram_chat_id` (`NOT NULL`,
indexed), `customer_telegram_username` and `customer_name`, plus a nullable
`customer_user_id` foreign key filled automatically when the chat ID matches a
linked `user`. Club members resolve from Telegram via `user.telegram_chat_id`,
which gains a partial unique index (`WHERE telegram_chat_id IS NOT NULL`), and
member-bot handlers enforce `isMember && status === 'Active' && !bannedAt`.
