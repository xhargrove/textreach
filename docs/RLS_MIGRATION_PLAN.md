# TextReach — phased Postgres RLS migration plan

This document defines **row-level security (RLS)** rollout for TextReach’s multi-tenant Postgres schema. It complements:

- [`supabase/sql/textreach_public_schema.sql`](../supabase/sql/textreach_public_schema.sql) — DDL (RLS not enabled today)
- [`docs/supabase-client-audit.md`](./supabase-client-audit.md) — who uses service role vs user-scoped clients today
- [`docs/SCHEMA_SYNC.md`](./SCHEMA_SYNC.md) — keeping Prisma/SQL/types aligned when adding policies

**Today:** Tenancy is enforced in the **application** (`requireOrganizationMember`, explicit `organizationId` filters). **`SUPABASE_SERVICE_ROLE_KEY`** bypasses RLS, so enabling RLS alone does not change behavior until callers use the **publishable key + user JWT** for tenant queries.

**Draft (not applied in CI):** Phase 0 policies for `User`, `Organization`, `Membership` only — [`docs/migrations_draft/rls_phase0_user_org_membership.sql`](./migrations_draft/rls_phase0_user_org_membership.sql) + [`docs/migrations_draft/README.md`](./migrations_draft/README.md).

---

## 1. Goals and non-goals

**Goals**

- Defense in depth: even with API bugs, `authenticated` role cannot read/write another org’s rows.
- Clear split: **user sessions** → RLS-bound queries; **workers, webhooks, registration** → service role (unchanged).
- Repeatable migrations (SQL files under `supabase/migrations/` or Supabase CLI), auditable policies.

**Non-goals (initial phases)**

- Replacing application-level membership checks (keep them during migration for compatibility).
- Fine-grained **OWNER / ADMIN / MEMBER** policy splits (plan assumes **any member** can access org data unless noted); add later as Phase 8+.
- RLS on **`auth.*`** schema (managed by Supabase).

---

## 2. Sensitivity and tenant scope matrix

| Table | Tenant key | Sensitivity | Notes |
|-------|------------|-------------|--------|
| **User** | — (global) | **Critical** | PII; links to `auth.users` via `supabaseAuthUserId`. Not org-scoped. |
| **Organization** | `id` | **High** | Tenant root; metadata. |
| **Membership** | `userId` + `organizationId` | **High** | Bridge table; defines access. |
| **Contact** | `organizationId` | **High** | PII (phone, email, names). |
| **List** | `organizationId` | **Medium** | Structural. |
| **Tag** | `organizationId` | **Medium** | Structural. |
| **ContactOnList** | via `contactId` / `listId` | **Medium** | Must match single org. |
| **ContactOnTag** | via `contactId` / `tagId` | **Medium** | Same. |
| **Segment** | `organizationId` | **Medium** | JSON definition may encode targeting rules. |
| **OrganizationMessagingProfile** | `organizationId` | **High** | Twilio Messaging Service SID (secret-adjacent). |
| **SendingPhoneNumber** | `organizationId` | **High** | E.164 + Twilio PN SID; inbound routing uses global `e164` uniqueness. |
| **Campaign** | `organizationId` | **High** | Message body, audience IDs, status. |
| **CampaignSendJob** | `organizationId` | **High** | Operational; concurrent send semantics (partial unique index). |
| **CampaignStatusTransition** | via `campaignId` | **Medium** | Audit trail. |
| **CampaignMessage** | via `campaignId` | **High** | Links contacts to outbound sends. |
| **SmsConversation** | `organizationId` | **High** | Participant phone E.164; inbox metadata. |
| **SmsConversationMessage** | via `conversationId` | **High** | Message body and routing metadata. |

---

## 3. Identity model for policies

Supabase JWT **`auth.uid()`** is the **Supabase Auth user id** (UUID), not TextReach `User.id`.

**Recommended pattern (no custom JWT claims required):**

```sql
-- Resolve app User.id from Supabase Auth uid (inline in policies or wrap in STABLE SQL helper).
-- Example predicate fragment:
-- EXISTS (
--   SELECT 1 FROM "User" u
--   WHERE u.id = <row_user_reference>
--     AND u."supabaseAuthUserId" = (SELECT auth.uid()::text)
-- )
```

**Org membership predicate (reusable idea):**

```sql
-- User is member of organization :org_id
EXISTS (
  SELECT 1
  FROM "Membership" m
  JOIN "User" u ON u.id = m."userId"
  WHERE m."organizationId" = :org_id
    AND u."supabaseAuthUserId" = (SELECT auth.uid()::text)
)
```

**Avoid `SECURITY DEFINER` helpers** until reviewed: they can widen access if written incorrectly. Prefer **`EXISTS` subqueries** duplicated across policies, then factor into **`STABLE` non-definer functions** that only read `User` / `Membership` (optional optimization).

**Special cases**

| Case | Client | RLS |
|------|--------|-----|
| Registration | Service role | Bypass; creates User + Org + Membership. |
| Session self-heal `User` insert | Service role (`session.ts`) | Bypass; no change in early phases. |
| Twilio inbound webhook | Service role or Edge function | Bypass; resolves org by `To` → `SendingPhoneNumber.e164`. |
| Campaign worker / launch pipeline | Service role | Bypass per [`supabase-client-audit.md`](./supabase-client-audit.md). |

---

## 4. Policy sketches (authenticated role)

Enable RLS **per table** then attach policies. Use **`FOR ALL`** or split **`SELECT` / `INSERT` / `UPDATE` / `DELETE`** if you need stricter write rules later.

**Naming convention:** `{table}_{role}_{operation}` e.g. `contact_member_select`.

### 4.1 Organization

- **SELECT / UPDATE:** row allowed if `EXISTS` membership for `Organization.id` and current auth user (via `User.supabaseAuthUserId = auth.uid()`).
- **INSERT:** typically **service role only** (registration); if org creation is ever user-facing, add a narrow policy (e.g. only during onboarding flow) — **default deny** for `authenticated` **INSERT**.

### 4.2 Membership

- **SELECT:** rows where `userId` belongs to current auth user **OR** rows for orgs the user belongs to (needed for admin listing members — scope to “same org members only” when product requires).
- **INSERT / DELETE:** start **service role only**; user-invite flows later → policies gated on role `OWNER`/`ADMIN` (Phase 8+).

### 4.3 User

- **SELECT:** row is self — `"User"."supabaseAuthUserId" = auth.uid()::text` (and optionally email match if dual-key).
- **UPDATE:** same predicate, limited columns if needed.
- **INSERT:** deny for `authenticated` (self-heal stays service role) **or** one policy matching Supabase Auth hook only.

### 4.4 Direct `organizationId` tables

**Contact, List, Tag, Segment, OrganizationMessagingProfile, SendingPhoneNumber, Campaign, CampaignSendJob, SmsConversation**

- **ALL:** `organizationId` in scope ⟺ membership predicate (Section 3) holds for that `organizationId`.

### 4.5 Join tables

**ContactOnList**

- **ALL:** `EXISTS` Contact in org AND `EXISTS` List in org **and** same `organizationId` on both sides:

```sql
EXISTS (
  SELECT 1 FROM "Contact" c
  JOIN "List" l ON l.id = "ContactOnList"."listId"
  WHERE c.id = "ContactOnList"."contactId"
    AND c."organizationId" = l."organizationId"
    AND <membership_ok(c."organizationId")>
)
```

**ContactOnTag** — same pattern with `Tag` instead of `List`.

### 4.6 Indirect org tables (no `organizationId` column)

**CampaignStatusTransition**

- **ALL:** `EXISTS (SELECT 1 FROM "Campaign" c WHERE c.id = "campaignId" AND <membership_ok(c."organizationId")>)`.

**CampaignMessage**

- **ALL:** same via `Campaign`.

**SmsConversationMessage**

- **ALL:** `EXISTS (SELECT 1 FROM "SmsConversation" s WHERE s.id = "conversationId" AND <membership_ok(s."organizationId")>)`.

### 4.7 Foreign keys and writes

Policies must allow inserts that respect FKs: e.g. inserting **CampaignMessage** requires visibility of parent **Campaign** under same org (policy handles via **EXISTS** on parent).

---

## 5. Phased migration plan

Phases are ordered to **reduce blast radius**: enable RLS with policies before switching app clients; service role continues to work throughout.

| Phase | Scope | Risk | What you ship |
|-------|--------|------|----------------|
| **0** | Prerequisites | Low | Document `auth.uid()` ↔ `User` mapping; decide SQL migration location (`supabase/migrations/` vs Prisma-only); staging flag. |
| **1** | **User** + **Membership** + **Organization** | **Medium** | Enable RLS + policies; **no app switch** yet (service role). Smoke-test with Supabase SQL “run as authenticated” or JWT test utility. |
| **2** | **Contact**, **List**, **Tag**, **Segment** | Medium | Direct `organizationId` policies; join tables **ContactOnList**, **ContactOnTag**. |
| **3** | **OrganizationMessagingProfile**, **SendingPhoneNumber** | Medium–High | Secrets-adjacent; verify messaging APIs still use admin until refactor. |
| **4** | **Campaign**, **CampaignSendJob**, **CampaignStatusTransition**, **CampaignMessage** | High | Large fan-out; worker remains service role. |
| **5** | **SmsConversation**, **SmsConversationMessage** | High | Inbox + bodies; webhook stays service role. |
| **6** | **GRANT** tightening | **High** | Revoke broad `SELECT` on tenant tables from `authenticated` if previously granted; rely on RLS. Coordinate with Supabase dashboard API settings. |
| **7** | **App refactors** | Medium–High | Move **user-facing** routes from `getSupabaseAdminClient()` to `getSupabaseServerClient()` where audit marks “candidate after RLS”; keep workers/register/webhook on admin. |
| **8+** | Role-based (OWNER/ADMIN/MEMBER) | Medium | Narrow **INSERT/DELETE** on Membership, destructive campaign actions, messaging profile edits, etc. |

**Migration order within SQL files**

1. Helper predicates optional — prefer inline `EXISTS` first.
2. `ALTER TABLE … ENABLE ROW LEVEL SECURITY` per table.
3. `CREATE POLICY …` for `authenticated` (and `anon` **none** on tenant data).
4. **Do not** revoke service role capabilities (Supabase bypass for service key).

---

## 6. Required app refactors (by phase)

Aligned with [`docs/supabase-client-audit.md`](./supabase-client-audit.md).

**Stays service role permanently (typical)**

- `app/api/auth/register/route.ts` — Auth Admin API + bootstrap inserts.
- `lib/auth/session.ts` — `User` lookup / self-heal (unless replaced by Edge Function + narrow DB policy).
- `lib/campaigns/campaign-send-job-service.ts`, `campaign-recipient-send.ts`, `campaign-launch-execution.ts`, `resolve-recipients.ts` — worker / launch pipeline.
- Twilio inbound — org resolution by `To` number without user session.

**Candidates to move to `getSupabaseServerClient()` after Phase 1–5 policies exist**

- `lib/auth/org-membership.ts` — membership check using user JWT.
- `lib/contacts/contact-repository.ts`, import, segments, inbox UI services, campaign **user-initiated** CRUD, messaging profile UI paths.

**Refactor pattern**

1. Route handler: keep `requireOrganizationMember`.
2. Replace `getSupabaseAdminClient()` with `await getSupabaseServerClient()` for DB reads/writes in that path only.
3. Integration test with real Supabase session or mocked JWT.

**Risk:** Any code path that runs **without** user cookies (background `after()`, cron) **must** remain service role.

---

## 7. Testing strategy

| Layer | Purpose |
|-------|---------|
| **SQL unit tests** | Optional **pgTAP** or Supabase test harness: policy allows own org; denies other org; denies anon. |
| **Local Supabase** | `supabase start` + apply migration; create two users, two orgs, swap JWT in psql/`supabase db execute`. |
| **Application integration** | Vitest + `@supabase/supabase-js` using **anon/publishable key** and **signed-in session** for org API routes after client refactor (Phase 7). |
| **Regression** | Existing API tests that mock admin client should add parallel tests with **RLS + server client** for critical routes (contacts list, campaign draft). |
| **Worker** | Assert send-job worker **still** uses service role and passes when RLS enabled (no behavior change). |

**Minimal checklist before production enable**

- [ ] Two-org isolation test for each phase’s tables (SQL or integration).
- [ ] Inbound webhook + worker smoke test with RLS **ON**.
- [ ] Registration + login + self-heal flow unchanged (service role paths).

---

## 8. Risk summary

| Risk | Mitigation |
|------|------------|
| Lockout after enabling RLS | Ship policies **before** tightening GRANTs; keep service role for operations that must bypass. |
| `auth.uid()` null | Anonymous requests see nothing on tenant tables; APIs already return 401 when no session before DB hit. |
| Performance | Policy uses indexed columns (`organizationId`, FK ids); avoid volatile functions; review `EXPLAIN` on hot queries. |
| **SECURITY DEFINER** misuse | Prefer inline `EXISTS`; review any definer function with security checklist. |
| Partial indexes / triggers | RLS independent; no change to `CampaignSendJob_active_campaign_unique`. |

---

## 9. Repeatable checklist for future schema changes

When adding a table or column:

1. Classify **tenant scope** (global vs `organizationId` vs indirect FK).
2. Add table to **this doc’s matrix** and to migration SQL.
3. `ENABLE ROW LEVEL SECURITY` + policies for `authenticated` before exposing via PostgREST with publishable key.
4. Update [`docs/supabase-client-audit.md`](./supabase-client-audit.md) — service role vs candidate.
5. Run tests from Section 7.

Also follow [`docs/SCHEMA_SYNC.md`](./SCHEMA_SYNC.md) for Prisma/SQL/type alignment.

---

## 10. Optional: custom JWT claims

If policies become too heavy, add a **Supabase Auth hook** or **JWT template** claim such as `app_user_id` or `org_ids[]`. **Pros:** simpler policies; **cons:** claim staleness, hook reliability, deployment coupling. Defer until Phase 7+ if needed.
