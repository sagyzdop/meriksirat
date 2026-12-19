# Every album goes through review on the website and drafts stay unlisted

> **Amends [ADR-0005](0005-album-drive-folders-are-always-public.md)** for the
> `/albums` listing only: Drive folders and direct `/albums/$albumId` links stay
> permanently public with no backend access gate.

There is one album concept, and **every album goes through review**, including
self-initiative albums (`request_id IS NULL`). Those follow the same steps as
albums linked to a request, with no deadline and no reminders.

Three facts are kept apart, because tying them together left no way to approve and
credit a shoot the customer wants kept out of the gallery:

- **Review** (`review_status`): `draft`, `awaiting_review`, `revision_required` or
  `approved`.
- **Listed**: whether an approved album shows on `/albums`. On by default at
  approval; the reviewer can keep the album unlisted.
- **Posted**: whether a listed album was sent to the NU Image Telegram channel.

The reviewer also sets **Counts toward semester total**, one toggle per album for
all of its authors. It starts on for albums linked to a request and off for
self-initiative albums, which do not count by club policy. It takes effect at
approval and does not depend on listing or posting. Co-authors are confirmed at
approval (`album_member.co_author_approved`), since that is when they are credited;
anyone who joins later needs confirming before the album counts for them.

Reviewers with `canReviewAlbums` approve or send back with feedback. Nobody
approves an album they authored, except an `admin`. A reviewer can change listing
and counting later, or send an approved album back, which unlists it and stops it
counting until it is approved again. Photos added after approval do not trigger a
new review.

Members with `canApprovePublication` post a listed album from the website: the
member bot sends the generated post to the public channel after an editable
preview. The channel has its own setting, separate from
`TELEGRAM_CLUB_CHANNEL_ID`, which receives the activity logs. This replaces the
earlier plan of copying the post by hand.

An album links to at most one request and a request can have many albums.
Photographers link albums to requests they are on, including completed ones, since
albums can arrive late; after approval only staff can change the link. While an
album is linked, its event name and date come from the request and are locked, so
the two cannot disagree. Unlinking keeps the values and makes them editable.
Linking or reviewing an album never changes the request's status
([ADR-0030](0030-requests-are-closed-by-hand.md)).

Review status is separate from derived storage health
([ADR-0018](0018-album-status-is-derived-with-six-statuses.md)) and is labeled
**Review** in admin tables and filters. Deleted and Lost albums drop out of the
review queue and cannot be posted.

Existing albums are backfilled as approved, listed, unlinked and counting, because
albums could not be linked to requests when they were made.

There is no authorization check on viewing an unlisted album, keeping ADR-0005's
direct CDN delivery intact, so reviewers, co-authors and customers can open it by
link. "Unlisted" means hidden from the gallery, not private.
