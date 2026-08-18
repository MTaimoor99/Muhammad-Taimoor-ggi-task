# GGI Task — AI Chat & Subscription Bundle Backend

## Assumptions

### Bundle quota selection ("deduct from the bundle with the latest remaining quota")

The spec's phrasing here is ambiguous — it could mean "the most recently
created/renewed bundle" or "the bundle with the most quota left." This
project goes with the latter reading:

- Once a user's free quota (`User.messages`) is exhausted, and they have
  multiple active subscription bundles, the next chat message is deducted
  from whichever bundle currently has the **most remaining quota** — not the
  oldest, the newest, or the soonest-to-expire.
- **Enterprise bundles are unlimited** (`maxMessages = -1` internally) and
  always outrank any finite bundle, regardless of the numbers involved.
- **Ties** (equal remaining quota) are broken by `startDate` descending —
  the more recently created bundle wins.

Rationale: this maximizes flexibility by draining whichever bundle can most
afford it, so a low-quota bundle stays usable right up to its renewal
instead of being starved while a fresher bundle with plenty of headroom
sits untouched.

### Billing simulation

The spec asks for auto-renewal and a random chance of "payment failure"
without specifying the trigger mechanism or failure rate, so:

- **Trigger**: a real `@nestjs/schedule` cron (`0 0 * * *`, UTC) runs the
  billing cycle once a day, processing every active bundle whose
  `renewalDate` has passed — the same "real cron, not a lazy check" approach
  used for the monthly free-quota reset. There's also a manual
  `POST /subscriptions/billing/run` that triggers the identical logic
  on-demand, since waiting for a real cron to fire isn't practical to
  demonstrate in a single session (same reasoning as the quota-reset cron).
  In a real deployment this endpoint would be admin-only or removed
  entirely in favor of the cron alone — it's exposed here purely for
  demoing/testing.
- **Payment failure rate**: 15%, picked arbitrarily as "occasionally, not
  rarely" — easy to change via `PAYMENT_FAILURE_RATE` in
  `subscription-bundle.entity.ts`.
- **Renewal semantics**: if `autoRenew` is true and the simulated payment
  succeeds, `usedMessages` resets to 0 and the cycle advances by one
  billing period (`startDate`/`endDate`/`renewalDate` shift forward); the
  bundle's `tier`/`price`/`maxMessages` are left untouched (no
  re-pricing on renewal). If the simulated payment fails, or `autoRenew`
  is false (including a cancelled bundle), the bundle is simply marked
  `isActive = false` — no renewal, no deletion, so usage history is
  preserved either way.

### Cancellation

The spec says cancellation should "end the current billing cycle, prevent
renewal, and preserve usage history," without saying whether that means
immediate termination or access continuing until the period already paid
for is up. This project takes the "cancel at period end" reading, which is
the standard behavior for most subscription products:

- `POST /subscriptions/:id/cancel` sets `autoRenew = false` and stamps
  `cancelledAt` — it does **not** touch `isActive` or delete the bundle.
  The bundle keeps working exactly as before (including being drawn from
  for chat quota) right up to its current `renewalDate`/`endDate`.
- The already-existing billing cycle does the actual "ending": once a
  cancelled bundle's `renewalDate` arrives, `autoRenew: false` makes it
  lapse (`isActive = false`) instead of renewing — no separate
  cancellation-specific lapse logic was needed, it falls out of the
  billing simulation rule above.
- **History is never deleted.** `SubscriptionBundle` rows are only ever
  updated, never removed, by cancellation, lapsing, or renewal, and
  `GET /subscriptions` returns a user's full bundle history regardless of
  `isActive`/`cancelledAt` — so past (including cancelled or lapsed)
  bundles stay visible and their linked chat messages (`ChatMessage.bundleId`)
  are untouched.
- Re-enabling auto-renew on a cancelled bundle (via the same toggle used
  elsewhere) clears `cancelledAt` back to `null` — an implicit "undo
  cancellation," so there's no separate un-cancel endpoint.
