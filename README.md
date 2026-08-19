# GGI Task — AI Chat & Subscription Bundle Backend

## Architecture

Two independent apps in one repo, `backend/` and `frontend/`, sharing no
code — they only ever talk to each other over the REST API. See **Running
with Docker** below for how they're wired together at runtime.

### Backend (`backend/`) — NestJS, DDD-style layering

Every feature is its own Nest module under `src/`, and each module is
internally split into the same layers, matching the spec's required
`domain/entities, services, repositories, controllers` shape:

```
src/<module>/
  domain/                plain TS classes + pure functions — zero NestJS/Prisma imports
  repositories/           translates between Prisma rows and domain objects
  services/               orchestration: business rules, calls repositories
  dto/                    class-validator request shapes
  <module>.controller.ts  HTTP boundary only — parses the request, calls a service, returns the result
  <module>.module.ts
```

- **`domain/`** holds all the actual business logic as plain
  functions/classes with no framework dependency — e.g.
  `selectBundleForConsumption`, `decideBillingOutcome`,
  `SubscriptionBundle.remainingQuota()`. This is exactly what makes it
  possible to unit test business rules with plain objects and no NestJS
  `TestingModule` (see **Testing** below).
- **`repositories/`** are the only files that import Prisma types. Each
  one maps rows to domain objects through a private `toDomain()` method,
  so a Prisma schema change can never leak a Prisma-specific type into
  business logic.
- **`services/`** never touch Prisma directly — always through a
  repository.
- **`controllers`** are thin: `@UseGuards(JwtAuthGuard)` +
  `@CurrentUser()` to get the authenticated user's id, then one call into
  a service.

| Module | Responsibility |
|---|---|
| `auth/` | login (bcrypt + JWT), `JwtAuthGuard`, `@CurrentUser()` decorator — used by every other protected module |
| `users/` | the `User` domain entity + repository (free-quota consumption and the monthly reset cron); no controller of its own |
| `chat/` | the mocked-AI chat endpoint; orchestrates which quota pool (free vs. bundle) a message is deducted from |
| `subscriptions/` | bundle CRUD, the billing-simulation cron, cancellation |
| `common/` | `PrismaService` (wraps the Prisma 7 driver-adapter client) + shared exceptions (`QuotaExceededException`) |

Cross-module wiring: `ChatModule` imports `UsersModule` and
`SubscriptionsModule` (a chat message can draw from either quota pool);
`ChatModule` and `SubscriptionsModule` both import `AuthModule` for the
guard, and `AuthModule` re-exports `UsersModule` so the guard's
user-still-exists check resolves correctly wherever it's used.

**Persistence:** PostgreSQL via Prisma 7 (driver adapter, not the
traditional query engine binary), three tables — `users`,
`chat_messages`, `subscription_bundles` (full schema in
`prisma/schema.prisma`). Migrations run automatically via
`docker-entrypoint.sh` on container start.

### Frontend (`frontend/`) — Next.js App Router, fully client-rendered

```
app/
  page.tsx                 login page ("/")
  layout.tsx                root layout — wraps everything in <AuthProvider>
  (app)/                    route group: authenticated pages share a sidebar
    layout.tsx               renders <Sidebar /> around the page content
    chat/page.tsx
    subscriptions/page.tsx
components/                 one component per page/concern: LoginForm, ChatInterface,
                             SubscriptionsInterface, Sidebar, ConfirmDialog
context/AuthContext.tsx     the only client-side store — JWT + user, backed by localStorage
lib/api.ts                  typed fetch wrapper for every backend endpoint
```

- **`lib/api.ts`** is deliberately the only module that knows an endpoint
  path or calls `fetch` directly — every component that talks to the
  backend goes through a typed function here (`login`, `askQuestion`,
  `getSubscriptions`, `cancelSubscription`, ...), never `fetch()` inline.
- **`AuthContext`** stores the JWT in `localStorage`, read via
  `useSyncExternalStore` rather than `useState`+`useEffect` — the latter
  pattern trips React's `set-state-in-effect` lint rule and causes an
  extra render on mount; `useSyncExternalStore` is the API React actually
  provides for syncing with an external source like `localStorage`, and
  it hydrates safely without one.
- Every page component is a client component (`"use client"`) — there's
  no server-rendered data fetching, because every API call needs a bearer
  token that only exists in the browser. Route protection is
  per-page (each page redirects to `/` on mount if there's no token)
  rather than centralized in a layout — a deliberate simplicity
  trade-off given there are only two protected pages.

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

**Any active paid bundle fully overrides free quota — not just for
consumption, but for visibility.** The moment a user has any active bundle
(Basic/Pro/Enterprise), their free monthly allowance (`User.messages`) is
neither deducted from nor reported by the API, even if that bundle is
currently exhausted. There's no "spill over to free quota once the paid
bundle runs out" fallback — running out of every active bundle is a
`QUOTA_EXCEEDED`, the same as running out of free quota with no bundle at
all. This is the opposite of "burn free credits first, then fall back to
paid": the free allowance sits in reserve, invisible and untouched, for as
long as *any* paid plan is active. (If every bundle later gets cancelled,
lapses, or expires, whatever free quota is left for the month — including
untouched — becomes visible and usable again immediately, no
special-casing needed.)

**"Deduct from the bundle with the latest remaining quota."** The spec's
phrasing here is ambiguous — it could mean "the most recently
created/renewed bundle" or "the bundle with the most quota left." This
project instead goes with a strict **tier-priority** reading: a higher
tier is always drawn down before a lower one, regardless of how much
quota either has left, applied only *among* a user's paid bundles (free
quota isn't part of this competition at all, per the rule above):

- **Enterprise > Pro > Basic.** With multiple active bundles, the message
  always goes to the highest tier the user holds that still has room —
  even if a lower tier has more quota left. A lower tier only gets drawn
  from once every higher tier the user holds is exhausted.
- **Enterprise bundles are unlimited** (`maxMessages = -1` internally), so
  once a user has an active Enterprise bundle, nothing else they hold is
  ever touched again while it stays active.
- **Ties** (same tier, e.g. two Basic bundles) are broken by `startDate`
  descending — the more recently created bundle wins.
- All of a user's active bundles are still shown in the chat history
  response regardless of tier or remaining quota — a bundle only
  disappears from the list once it lapses/expires/deactivates, not once
  it's drained.

Rationale: this matches how tiered plans are usually expected to behave —
the plan you're paying the most for is the one that gets used, so
upgrading to Pro or Enterprise visibly changes which plan is consumed
rather than just adding more capacity to a shared pool.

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
