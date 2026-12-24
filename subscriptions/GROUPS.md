# Group subscriptions

Apply `schema.sql` for a fresh database, then `groups.sql` before deploying this worker.
Existing subscriptions and keys are preserved. Do not upload `secrets/` or local Wrangler state.

A group is one package for several people. Creating it takes a name, the number of people (1-100) and
a duration, and returns one activation code per person, each for one device. More people can be added
later. Everyone shares the group's end date: renewing the group renews all its codes. Suspending the
group stops them all, and deleting it deletes its codes. The capacity columns from the first version
are still in the database but are no longer used as limits.

Durations support days, calendar months, calendar years and an exact date/time. Adding
a duration extends from the current expiry, or today for expired subscriptions. Selecting
an exact date replaces the expiry. Renewal does not clear suspension.

Device management lists anonymous installation identifiers and last check-in dates.
Blocking a device frees its slot and prevents that installation from reactivating with
the same code. Reinstalling/resetting application data can generate a new identifier.

Deleting a customer's code removes its device allocations and group membership, and
retains an audit event without the customer name or key. The UI requires confirmation for permanent deletion. No customer data is deleted
during deployment. Signed offline leases may remain valid for up to 24 hours; online
clients normally refresh hourly or when activation is requested.

## Admin panel

`public/` is plain HTML, CSS and JavaScript with no build step. Light and dark themes share one
set of CSS variables; the choice is remembered per browser. The admin key is kept in memory only.
`rename` (customer) and `edit` (group name) were added to the API with this panel.

Publishing: Cloudflare Workers Builds is connected to this repository. A push to `reels-studio` that
changes this folder runs `npx wrangler deploy` and updates the live panel within a few minutes, so test
first. Secrets stay on Cloudflare. To undo a release, roll back in the Worker's Deployments tab.
