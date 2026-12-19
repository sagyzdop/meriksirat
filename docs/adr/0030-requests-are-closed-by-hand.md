# Requests are closed by hand, not by their albums

A request's status used to be derived from its linked albums' review, so a
request could only finish by publishing an album, and customers saw the internal
review back and forth. Personal shoots, private club events and photos delivered
outside Meriksirat had no way to finish at all.

Staff with `canManageRequests` now complete, reject or reopen a request
themselves. Requests and albums know about each other through `album.request_id`,
but neither changes the other's status. We considered completing a request
automatically once every photographer's album was approved, and rejected it: staff
know when a job is done, and the albums alone cannot show it. Completing a request
with unapproved albums, or with none, warns but is allowed.

`photo_request` stores only how it was closed: `completed_at`, `rejected_at` with
a reason, or `cancelled_at` (customer only), each with who did it. Pending and
Taken are still derived from the number of photographers, in the spirit of
[ADR-0006](0006-parent-status-derived-from-items.md). Reopening a completed
request keeps its photographers; rejecting releases them, so a reopened rejected
request starts with none. A request the customer cancelled cannot be reopened.

There is no "personal" flag on requests. It would only have changed whether an
album is listed and whether it counts, and the reviewer already decides both per
album ([ADR-0028](0028-album-review-and-unlisted-listing-on-website.md)).
