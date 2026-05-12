-- DRAFT — NOT APPLIED BY REPO AUTOMATION
-- TextReach Phase 0 RLS: User, Organization, Membership only.
-- Preconditions: tables exist per supabase/sql/textreach_public_schema.sql
-- Identity: auth.uid()::text = "User"."supabaseAuthUserId"
--
-- After apply: authenticated Supabase JS can read scoped rows; service_role unchanged (bypasses RLS).
-- See docs/migrations_draft/README.md for test plan and rollback.

-- -----------------------------------------------------------------------------
-- User: each auth user reads only their app User row
-- -----------------------------------------------------------------------------
ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_select_own" ON "User";
CREATE POLICY "user_select_own" ON "User"
  FOR SELECT
  TO authenticated
  USING ("supabaseAuthUserId" = (SELECT auth.uid()::text));

-- Optional later: tighten INSERT/UPDATE for self-service profile (not required for current app paths)

-- -----------------------------------------------------------------------------
-- Membership: member sees only their membership rows
-- -----------------------------------------------------------------------------
ALTER TABLE "Membership" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "membership_select_own" ON "Membership";
CREATE POLICY "membership_select_own" ON "Membership"
  FOR SELECT
  TO authenticated
  USING (
    "userId" IN (
      SELECT "id" FROM "User" WHERE "supabaseAuthUserId" = (SELECT auth.uid()::text)
    )
  );

-- -----------------------------------------------------------------------------
-- Organization: readable if user has a Membership row for that org
-- -----------------------------------------------------------------------------
ALTER TABLE "Organization" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "organization_select_via_membership" ON "Organization";
CREATE POLICY "organization_select_via_membership" ON "Organization"
  FOR SELECT
  TO authenticated
  USING (
    "id" IN (
      SELECT m."organizationId"
      FROM "Membership" m
      WHERE m."userId" IN (
        SELECT "id" FROM "User" WHERE "supabaseAuthUserId" = (SELECT auth.uid()::text)
      )
    )
  );

-- -----------------------------------------------------------------------------
-- ROLLBACK (run manually if reverting Phase 0)
-- -----------------------------------------------------------------------------
-- DROP POLICY IF EXISTS "organization_select_via_membership" ON "Organization";
-- ALTER TABLE "Organization" DISABLE ROW LEVEL SECURITY;
-- DROP POLICY IF EXISTS "membership_select_own" ON "Membership";
-- ALTER TABLE "Membership" DISABLE ROW LEVEL SECURITY;
-- DROP POLICY IF EXISTS "user_select_own" ON "User";
-- ALTER TABLE "User" DISABLE ROW LEVEL SECURITY;
