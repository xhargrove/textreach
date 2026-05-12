# Draft migrations (not applied)

SQL in this folder is **documentation and planning only**. It is **not** run by `prisma migrate` or CI until promoted deliberately.

## `rls_phase0_user_org_membership.sql`

**Goal:** Enable RLS on **`User`**, **`Organization`**, and **`Membership`** only — defense in depth for **`authenticated`** PostgREST access.

**Non-goals (explicit):**

- Does **not** change **service-role** behavior (bypasses RLS) — workers, webhooks, registration, and current org APIs stay on `getSupabaseAdminClient()` until a later phased migration.
- Does **not** enable RLS on tenant data tables (`Contact`, `Campaign`, …) in this draft.

**Rollback:** included at bottom of the SQL file (`DROP POLICY` → `DISABLE ROW LEVEL SECURITY`).

## Test plan (before applying in any environment)

1. **Staging Supabase** — apply SQL manually on a **branch database** or disposable project.
2. **Smoke:** Sign-in still works; dashboard loads; org APIs still succeed (they use service role — should be unchanged).
3. **Negative (future):** After `verifyOrgMembership` is optionally moved to `getSupabaseServerClient()`, integration test: user A cannot `select` user B’s `Membership` rows via JS client (requires live Supabase + real sessions — not in Vitest today).
4. **Verify service role:** Worker `GET /api/worker/campaign-send-jobs` still processes jobs; Twilio webhook still inserts inbound rows.

**Promotion criteria:** Staging passes (2) and (4); security review of policies; update `supabase/sql/textreach_public_schema.sql` and [`docs/RLS_MIGRATION_PLAN.md`](../RLS_MIGRATION_PLAN.md) when policies are applied for real.
