# Every album goes through review on the website and drafts stay unlisted

> **Amends [ADR-0005](0005-album-drive-folders-are-always-public.md)** for the
> `/albums` listing only: Drive folders and direct `/albums/$albumId` links stay
> permanently public with no backend access gate.

There is one album concept, and **every album goes through review** — including
albums not linked to a photography request. Own-initiative albums
(`request_id IS NULL`) follow the exact same submit → review → publish flow
through the Q&T and Internal gates as request-linked albums, simply with no
assignment deadline and no deadline reminders.

`album` gains the editorial columns from the old bot: `request_id` (nullable FK
-> `photo_request.id`, `onDelete: 'set null'`), `review_status` (`draft`,
`awaiting_review`, `revision_required`, `approved`, `published`; default
`draft`, existing albums backfilled to `published`), `caption`,
`first_submitted_at`, `last_submitted_at`, `review_feedback`, `approved_by`,
`approved_at`, `published_by` and `published_at`. `album_member` gains
`co_author_approved` for publication-time co-author confirmation, with no
per-author `minimum_eligible` flag: every author of a published album counts
equally toward semester minimums, co-authors included.

Editorial `review_status` is separate from derived storage health
([ADR-0018](0018-album-status-is-derived-with-six-statuses.md)). In admin tables
and filters it is labeled **Review** (`reviewStatus`) so it stays distinct from
the existing storage **Status** and **Storage** filters. Deleted and Lost albums
drop out of both the review queue and the publication queue.

Photographers optionally link an album to one of their assignments and submit or
resubmit directly from `/albums/$albumId`, removing the old bot's
clipboard-parsing bridge. Reviewers with `canReviewAlbums` approve or send back
with feedback (guarded by `last_submitted_at`, while `first_submitted_at` stays
immutable for on-time grading). Publishers with `canApprovePublication` confirm
co-authors, copy the generated Telegram HTML post to publish manually in the
club channel, and mark the album published. The member bot notifies the
photographer on revision requests and publication. `photo_request` status is
derived from `cancelled_at`, active assignments and linked albums'
`review_status`, never stored
([ADR-0006](0006-parent-status-derived-from-items.md)).

New albums start as `draft` and stay unlisted in the public `/albums` gallery UI
until `published`, backed by a published partial index so pagination stays
dense. There is no backend authorization check on viewing an unlisted album,
keeping ADR-0005's direct CDN delivery intact so reviewers and co-authors can
open drafts by direct link.
