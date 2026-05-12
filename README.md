# TextReach

**Canonical repository root:** `package.json`, `app/`, `lib/`, `proxy.ts`, `docs/`, and `vercel.json` live at the **root of this repo**. Next.js resolves routes from `app/` next to `package.json`. A nested `./textreach/` directory is **not** supported — `.gitignore` includes `/textreach/` so an accidental duplicate tree is not committed; delete any local nested copy if present.

Multi-tenant SMS workspace on **Next.js**: contacts (CRM-lite), CSV import, lists/tags/segments for audiences, **campaigns** with queue-backed outbound sends, **inbox** for inbound replies, and org-scoped REST APIs under `/api/organizations/[organizationId]/…`.

**Auth** uses **Supabase Auth** (`/auth/sign-up`, `/auth/sign-in`). Sign-up provisions an app user, organization, and membership. The dashboard lives at `/dashboard/[organizationId]/…` (contacts, campaigns, inbox, SMS settings).

For deep operational context (session resolution, webhook internals, security notes, file index), see **[`docs/HANDOFF.md`](docs/HANDOFF.md)**.

---

## Stack (short)

| Area | Choice |
|------|--------|
| App | Next.js 16 (App Router), React 19, TypeScript |
| Data | Supabase Postgres via **service-role** Supabase JS at runtime; **Prisma** for migrations/codegen |
| SMS | Twilio (REST + inbound webhook) |
| Tests | Vitest |

Exact versions: `package.json`. Next.js APIs may differ from older docs—see `AGENTS.md` / `CLAUDE.md`.

---

## Local setup

1. **Install**

   ```bash
   npm install
   ```

2. **Environment**

   ```bash
   cp .env.example .env
   ```

   Fill at least the Supabase variables (see [Environment variables](#environment-variables)). For Prisma CLI (`migrate`, `studio`), set **`DATABASE_URL`** to your Postgres connection string (Supabase → Project Settings → Database).

3. **Database objects**

   - **Option A — SQL snapshot (good for greenfield / Supabase SQL Editor):** run [`supabase/sql/textreach_public_schema.sql`](supabase/sql/textreach_public_schema.sql) against your Supabase database.
   - **Option B — Prisma migrations:** with `DATABASE_URL` set, run:

     ```bash
     npm run db:migrate:dev
     ```

   Keep snapshots and migrations aligned over time; see [`docs/SCHEMA_SYNC.md`](docs/SCHEMA_SYNC.md) if you change schema.

4. **Run the app**

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000). Create an account at **`/auth/sign-up`**, then open **`/dashboard/<organizationId>/contacts`** (org id is shown after registration or in the dashboard header).

5. **Optional — Twilio**

   Without Twilio credentials the UI works; sends and inbound SMS will fail until credentials and org sender settings are configured.

6. **Optional — local API testing without a browser session**

   **`DEV_IMPERSONATE_USER_ID`** (development only; see `.env.example`). Never use on production or preview builds.

---

## Environment variables

Authoritative comments and optional tuning knobs are in **[`.env.example`](.env.example)**.

### Required for the app (production boot)

| Variable | Role |
|----------|------|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` **or** `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser-safe key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only; used for tenant APIs and admin client |

If any of these are missing in **production**, the first matched request fails fast (see `proxy.ts`, `lib/env/deployment.ts`).

### Twilio (required for real SMS)

| Variable | Role |
|----------|------|
| `TWILIO_ACCOUNT_SID` | Platform REST |
| `TWILIO_AUTH_TOKEN` | Platform REST |
| `TWILIO_WEBHOOK_BASE_URL` | **Recommended in production:** stable `https://your-domain.com` origin for validating inbound `X-Twilio-Signature` (avoids proxy/host mismatches). If unset, the handler falls back to the request URL / `Host` (warned once in prod). |

Per-organization sender identity (**Messaging Service SID** `MG…`, sending numbers, default From) is stored in the database and edited in the dashboard under **SMS settings**.

### Campaign worker / cron

| Variable | Role |
|----------|------|
| `CAMPAIGN_SEND_WORKER_SECRET` | **`POST`** `/api/worker/campaign-send-jobs` with `Authorization: Bearer …` (manual or external scheduler). Optional JSON body: `{ "maxJobs": number }`. |
| `CRON_SECRET` | **`GET`** same path (e.g. **Vercel Cron**) with `Authorization: Bearer …`. |

If **both** are set, **`GET` accepts only `CRON_SECRET`** and **`POST` only `CAMPAIGN_SEND_WORKER_SECRET`**. If **neither** is set in production, a **one-time warning** is logged; campaign drain may rely only on Next.js **`after()`** scheduled from launch.

### Tooling only (not used by org-data runtime paths)

| Variable | Role |
|----------|------|
| `DATABASE_URL` | Prisma CLI (`npm run db:migrate:dev`, `npm run db:migrate`, `npm run db:studio`) |

---

## Database setup

- **Canonical SQL picture:** [`supabase/sql/textreach_public_schema.sql`](supabase/sql/textreach_public_schema.sql).
- **Migrations:** `prisma/schema.prisma` + `prisma/migrations/` — deploy with `npm run db:migrate`, local iteration with `npm run db:migrate:dev`.
- **Runtime:** org routes use **Supabase JS + service role**, not Prisma Client in request handlers.
- **Drift / types:** [`docs/SCHEMA_SYNC.md`](docs/SCHEMA_SYNC.md); optional checks: `npm run db:schema:validate`, `npm run db:schema:check`.

**Postgres RLS** is not implemented in-repo; tenant isolation is **application-layer** (`requireOrganizationMember`, etc.). Roadmap: [`docs/RLS_MIGRATION_PLAN.md`](docs/RLS_MIGRATION_PLAN.md).

---

## Twilio setup

1. **Environment:** set `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` on the server.
2. **Inbound webhook:** in the Twilio console, set the SMS webhook URL to:

   `https://<your-domain>/api/webhooks/twilio/sms`  
   (**POST**, form-urlencoded).

3. **Signature validation:** set **`TWILIO_WEBHOOK_BASE_URL`** to your public origin (`https://…`) so Twilio’s signature matches the URL Twilio used when posting (especially behind reverse proxies or internal URLs).

4. **Outbound / From:** in the app, open **`/dashboard/[organizationId]/settings/messaging`** and configure a **Messaging Service SID** (`MG…`) and/or **sending phone numbers** (and default sender). Campaigns can override From per draft.

---

## Campaign worker & cron behavior

- **Launch:** creating/processing sends enqueues **`CampaignSendJob`** rows; launch uses Next.js **`after()`** to process a capped batch without blocking the HTTP response (see `.env.example` for optional `CAMPAIGN_*` tuning).
- **Worker route:** **`/api/worker/campaign-send-jobs`**
  - **GET** — intended for **Vercel Cron** (`Authorization: Bearer <CRON_SECRET>`).
  - **POST** — manual/automation (`Authorization: Bearer <CAMPAIGN_SEND_WORKER_SECRET>`).
- **Schedule:** [`vercel.json`](vercel.json) runs cron **`GET`** every **2 minutes** (`*/2 * * * *`). Adjust if you need different throughput or cost.

Implementation touchpoints: `app/api/worker/campaign-send-jobs/route.ts`, `lib/worker/campaign-worker-auth.ts`, `lib/campaigns/campaign-send-job-service.ts`.

---

## Testing & CI

**Commands**

```bash
npm run lint          # ESLint
npx tsc --noEmit      # Typecheck (no emit)
npm test              # Vitest (vitest run)
npm run test:watch    # Vitest watch mode
npm run build         # prisma generate + next build
```

**Production-shaped build without a filled `.env`** (CI-style placeholders). Use **explicit** variable names—do not paste `NEXT_PUBLIC_*` as a glob on **zsh** or you’ll get `zsh: no matches found`:

```bash
NEXT_PUBLIC_SUPABASE_URL=http://localhost \
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=placeholder \
SUPABASE_SERVICE_ROLE_KEY=placeholder \
DATABASE_URL="postgresql://user:pass@localhost:5432/db?schema=public" \
npm run build
```

(`DATABASE_URL` is only required for `prisma generate` during `npm run build`.)

**Pull requests:** GitHub Actions runs lint, TypeScript, Vitest, and production build (see [`.github/workflows/ci.yml`](.github/workflows/ci.yml)).

Representative test areas: org route tenancy (`tests/org-api-route-tenancy.test.ts`), worker auth, Twilio webhook/inbound, campaigns, imports—full inventory in **`docs/HANDOFF.md` §8**.

---

## Deployment checklist (production)

1. **Supabase:** project live; **`NEXT_PUBLIC_*`** and **`SUPABASE_SERVICE_ROLE_KEY`** set on the host; schema applied (**SQL snapshot and/or** `npm run db:migrate` against prod `DATABASE_URL`).
2. **Twilio:** `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN`; **`TWILIO_WEBHOOK_BASE_URL`** matches public URL; SMS webhook points at **`/api/webhooks/twilio/sms`**.
3. **Worker:** set **`CRON_SECRET`** for Vercel Cron; optionally **`CAMPAIGN_SEND_WORKER_SECRET`** for **`POST`** triggers. Confirm cron path matches [`vercel.json`](vercel.json).
4. **Smoke:** sign up → SMS settings → sending number or Messaging Service → draft campaign → launch → confirm worker drains jobs → inbound reply appears in inbox (staging-oriented steps: [`docs/STAGING_SMOKE_TEST_CHECKLIST.md`](docs/STAGING_SMOKE_TEST_CHECKLIST.md)).
5. **Observability:** structured logs / events documented in [`docs/OBSERVABILITY.md`](docs/OBSERVABILITY.md).

Hosted deployment commonly targets **Vercel** (link repo, set env vars, promote after migrations).

---

## Architecture (overview)

| Concern | Where |
|---------|--------|
| Org REST API | `app/api/organizations/[organizationId]/**/route.ts` |
| Registration | `app/api/auth/register/route.ts` |
| Twilio inbound | `app/api/webhooks/twilio/sms/route.ts` → `lib/inbox/*` |
| Campaign worker | `app/api/worker/campaign-send-jobs/route.ts` |
| Dashboard shell / tenancy | `app/dashboard/[organizationId]/layout.tsx`, `lib/auth/*` |
| Production env gate | `proxy.ts`, `lib/env/deployment.ts` |
| Admin Supabase client (service role) | `lib/supabase/admin.ts` |

**Legacy:** `app/api/auth/[...nextauth]/route.ts` returns **410** (NextAuth removed).

More detail: **`docs/HANDOFF.md`** (session mapping, webhook signing rules, security/compliance, backlog).

---

## Documentation index

| Doc | Purpose |
|-----|---------|
| [`docs/HANDOFF.md`](docs/HANDOFF.md) | Engineering handoff: architecture, env edge cases, tests, backlog |
| [`docs/PRODUCTION_READINESS_AUDIT.md`](docs/PRODUCTION_READINESS_AUDIT.md) | Rolling audit status & release validation |
| [`docs/LAUNCH_EXECUTION_CHECKLIST.md`](docs/LAUNCH_EXECUTION_CHECKLIST.md) | Owner tasks, evidence, rollback, monitors |
| [`docs/STAGING_SMOKE_TEST_CHECKLIST.md`](docs/STAGING_SMOKE_TEST_CHECKLIST.md) | Staging smoke + runbook (logs & DB) |
| [`docs/STAGING_EXECUTION_RECORD.md`](docs/STAGING_EXECUTION_RECORD.md) | Operator-filled evidence & signoff (HTTPS staging) |
| [`docs/SCHEMA_SYNC.md`](docs/SCHEMA_SYNC.md) | Schema layering & drift |
| [`docs/RLS_MIGRATION_PLAN.md`](docs/RLS_MIGRATION_PLAN.md) | Row-level security roadmap |
| [`docs/OBSERVABILITY.md`](docs/OBSERVABILITY.md) | Logging / monitor query specs |
| [`docs/MEMBERSHIP_SERVER_CLIENT.md`](docs/MEMBERSHIP_SERVER_CLIENT.md) | Why membership stays on service role until RLS |
