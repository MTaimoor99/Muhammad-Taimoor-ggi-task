# GGI Task — AI Chat & Subscription Bundle Backend

## Running with Docker

The whole stack — PostgreSQL, the NestJS backend, and the Next.js frontend
— runs via a single `docker-compose.yml` at the repo root. You only need
Docker Desktop (or Docker Engine + Compose) installed; no local Node,
Postgres, or `npm install` is required.

### 1. Start it up

```bash
docker compose up --build
```

That's it. On first run this will:

- build the `backend` and `frontend` images,
- start Postgres and wait for it to report healthy,
- run `prisma migrate deploy` to create the schema,
- run the seed script (creates one demo user — see below),
- start the NestJS API and the Next.js app.

Once you see `Nest application successfully started` and the Next.js
`Ready` log, open **http://localhost:3000** in a browser.

Run it in the background instead with `docker compose up --build -d`, and
follow logs later with `docker compose logs -f`.

### 2. Log in

A demo account is seeded automatically:

- **Email:** `demo@ggi-task.dev`
- **Password:** `password123`

It starts on the Free tier with 3 messages for the month.

### 3. Ports

| Service | URL | Notes |
|---|---|---|
| Frontend | http://localhost:3000 | the app itself |
| Backend API | http://localhost:3001 | Nest listens on 3000 *inside* the container |
| Postgres | localhost:5435 | for connecting with a DB client if you want to poke around; mapped off the standard 5432 in case you already have a local Postgres running |

If any of those host ports are already taken on your machine, override them
by copying `.env.example` to `.env` at the repo root and changing
`FRONTEND_PORT` / `BACKEND_PORT` / `POSTGRES_PORT` — Compose picks up `.env`
automatically, no need to pass `--env-file`.

### 4. Stopping / resetting

```bash
docker compose down          # stop containers, keep the database volume
docker compose down -v       # stop and wipe the database too (fresh reseed next `up`)
```

### Running without Docker

Not the primary path, but if you'd rather run things locally: start a
Postgres instance yourself, copy `backend/.env.example` to `backend/.env`
and point `DATABASE_URL` at it, then from `backend/`: `npm install`,
`npx prisma migrate dev`, `npm run prisma:seed`, `npm run start:dev`. From
`frontend/`: copy `.env.local.example` to `.env.local`, `npm install`,
`npm run dev`.

## Testing

From `backend/`: `npm test` runs the Jest unit suite (currently 24 tests,
no database needed — everything talks to a mocked `PrismaService`).

Coverage is layered the same way across every feature:

- **Domain** (`domain/*.entity.ts`) — pure functions with no NestJS/Prisma
  dependency, so they're tested directly with plain objects: bundle
  selection (`selectBundleForConsumption`), the billing decision
  (`decideBillingOutcome`).
- **Service** (`services/*.service.ts`) — orchestration tested with a
  mocked repository, e.g. `BillingService`/`FreeQuotaResetService` calling
  the right repository method for a given outcome.
- **Repository** (`repositories/*.repository.ts`) — the actual Prisma call
  shape tested with a mocked `PrismaService`, e.g. confirming
  `resetFreeTierMessages` only ever touches `subscriptionType: 'Free'`
  rows, or that `consumeFreeMessage`'s `gt: 0` guard is really in the
  `where` clause.

### Why the two crons (free-quota reset, billing) are unit tested instead of "just waiting to see it fire"

Both `FreeQuotaResetService.resetFreeTierQuota` (midnight UTC on the 1st of
the month) and `BillingService.handleScheduledBilling` (daily at midnight
UTC) are real `@nestjs/schedule` `@Cron` jobs, not lazy checks — see the
Billing simulation entry below for why that choice was made. The problem
that creates: **there's no practical way to test "does this fire at the
right wall-clock time"** within a normal dev/test session. You can't fast-
forward a real cron, and waiting for the actual date is obviously not
viable.

So the tests target the thing that actually *can* be tested deterministically
— the logic the cron calls — rather than the clock trigger itself:

- The cron handler itself is a two-line wrapper (`await
  this.resetFreeTierQuota()` / `runBillingCycle()` + a log line), so once
  the method it delegates to is fully covered, there's nothing meaningfully
  left in the handler to unit test.
- `FreeQuotaResetService`/`BillingService`'s actual logic, and the
  repository calls beneath them, are fully unit tested (see above) with a
  mocked repository/Prisma so the assertions are exact and instant instead
  of depending on real time passing.
- The one thing unit tests fundamentally can't prove — "does `@Cron(...)`
  really get invoked by NestJS's scheduler at the configured time" — was
  instead verified by manual, live invocation against the real database:
  for the quota reset, by calling `FreeQuotaResetService` directly through
  Nest's DI container (`NestFactory.createApplicationContext`); for
  billing, via the `POST /subscriptions/billing/run` endpoint that exists
  partly for this exact reason (see below). Both confirmed the real
  database state changed correctly. That's a manual smoke test, not a unit
  test — it's included here for completeness on *why* it's an acceptable
  substitute for the untestable part.

## Assumptions

### Quota consumption order: paid bundles override free quota

Two related decisions about which pool a chat message draws from:

**A usable paid bundle always takes priority over free quota.** Once a
user has any active, non-exhausted bundle (Basic/Pro/Enterprise), a
message is deducted from that bundle instead of their free monthly
allowance (`User.messages`) — free quota is **not** touched at all while a
paid bundle can cover the request. Free quota is only drawn from as a
fallback, when the user has no bundle or every bundle they have is
exhausted/inactive/expired. This is the opposite of "burn free credits
first, then fall back to paid": the free allowance sits in reserve for as
long as a paid plan is active, rather than draining alongside it. (If
every bundle later gets cancelled or lapses, whatever free quota is left
for the month — including untouched — becomes available again
immediately, no special-casing needed.)

**"Deduct from the bundle with the latest remaining quota."** The spec's
phrasing here is ambiguous — it could mean "the most recently
created/renewed bundle" or "the bundle with the most quota left." This
project goes with the latter reading, applied only *among* a user's paid
bundles (free quota isn't part of this competition at all, per the rule
above):

- With multiple active bundles, the message goes to whichever one
  currently has the **most remaining quota** — not the oldest, the newest,
  or the soonest-to-expire.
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
