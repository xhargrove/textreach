import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import type { Database } from "@/lib/supabase/database.types";
import { logRegisterEvent } from "./register-logging";

export type RegisterAccountInput = {
  name: string;
  email: string;
  password: string;
  organizationName: string;
};

export type RegisterAccountResult = {
  userId: string;
  organizationId: string;
};

function isPostgresUniqueViolation(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return err.code === "23505" || (err.message ?? "").includes("duplicate key");
}

function isDuplicateSupabaseAuthUser(err: { message?: string; status?: number } | null): boolean {
  if (!err?.message) return false;
  const m = err.message.toLowerCase();
  if (err.status === 422 && m.includes("already")) return true;
  return (
    m.includes("already been registered") ||
    m.includes("user already registered") ||
    (m.includes("email") && m.includes("already"))
  );
}

function organizationSlugBase(name: string): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50) || "organization";
  return base;
}

async function rollbackPartialRegistration(
  admin: SupabaseClient<Database>,
  ids: { authUserId: string; userId?: string; organizationId?: string },
) {
  const { authUserId, userId, organizationId } = ids;

  if (organizationId) {
    const { error } = await admin.from("Organization").delete().eq("id", organizationId);
    if (error) {
      logRegisterEvent("rollback_step_failed", {
        step: "delete_organization",
        code: String(error.code ?? ""),
      });
    }
  }

  if (userId) {
    const { error } = await admin.from("User").delete().eq("id", userId);
    if (error) {
      logRegisterEvent("rollback_step_failed", {
        step: "delete_user",
        code: String(error.code ?? ""),
      });
    }
  }

  const { error: authDelErr } = await admin.auth.admin.deleteUser(authUserId);
  if (authDelErr) {
    logRegisterEvent("rollback_step_failed", {
      step: "delete_auth_user",
      messageLen: authDelErr.message?.length ?? 0,
    });
  } else {
    logRegisterEvent("rollback_complete", {});
  }
}

/**
 * Creates Supabase Auth user, app `User`, `Organization`, and OWNER `Membership`.
 * Rolls back partial rows and deletes the auth user on failure after `createUser`.
 */
export async function registerOrganizationOwner(
  admin: SupabaseClient<Database>,
  input: RegisterAccountInput,
): Promise<RegisterAccountResult> {
  const email = input.email.trim().toLowerCase();
  logRegisterEvent("attempt", {});

  const { data: existingByEmail } = await admin
    .from("User")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (existingByEmail) {
    logRegisterEvent("conflict_email", {});
    throw ApiError.conflict("A user with this email already exists.");
  }

  const created = await admin.auth.admin.createUser({
    email,
    password: input.password,
    email_confirm: true,
    user_metadata: { name: input.name.trim() },
  });

  if (created.error || !created.data.user) {
    if (isDuplicateSupabaseAuthUser(created.error)) {
      logRegisterEvent("conflict_auth_duplicate", {});
      throw ApiError.conflict(
        "An account with this email may already exist. Try signing in or use password recovery.",
      );
    }
    logRegisterEvent("auth_create_failed", {
      status: created.error?.status ?? 0,
    });
    throw ApiError.badRequest(created.error?.message || "Could not create auth user.");
  }

  const authUserId = created.data.user.id;
  let userId: string | undefined;
  let organizationId: string | undefined;

  try {
    const nowIso = new Date().toISOString();

    const { data: user, error: userError } = await admin
      .from("User")
      .insert({
        id: randomUUID(),
        email,
        name: input.name.trim(),
        supabaseAuthUserId: authUserId,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .select("id")
      .single();

    if (userError || !user) {
      if (isPostgresUniqueViolation(userError)) {
        logRegisterEvent("db_unique_violation", { table: "User" });
        throw ApiError.conflict("A user with this email already exists.");
      }
      throw new Error(`Failed to create local user: ${userError?.message ?? "unknown"}`);
    }
    userId = user.id;

    const slugBase = organizationSlugBase(input.organizationName.trim());
    let slug = slugBase;
    let slugAvailable = false;
    for (let i = 1; i <= 50; i += 1) {
      const { data: existingSlug } = await admin
        .from("Organization")
        .select("id")
        .eq("slug", slug)
        .maybeSingle();
      if (!existingSlug) {
        slugAvailable = true;
        break;
      }
      slug = `${slugBase}-${i}`;
    }
    if (!slugAvailable) {
      throw ApiError.conflict(
        "Could not allocate a unique organization URL slug. Try a different organization name.",
      );
    }

    const { data: organization, error: orgError } = await admin
      .from("Organization")
      .insert({
        id: randomUUID(),
        name: input.organizationName.trim(),
        slug,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .select("id")
      .single();

    if (orgError || !organization) {
      if (isPostgresUniqueViolation(orgError)) {
        logRegisterEvent("db_unique_violation", { table: "Organization" });
        throw ApiError.conflict(
          "An organization with this name or URL slug already exists. Try a different name.",
        );
      }
      throw new Error(`Failed to create organization: ${orgError?.message ?? "unknown"}`);
    }
    organizationId = organization.id;

    const { error: membershipError } = await admin.from("Membership").insert({
      id: randomUUID(),
      userId: user.id,
      organizationId: organization.id,
      role: "OWNER",
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    if (membershipError) {
      if (isPostgresUniqueViolation(membershipError)) {
        logRegisterEvent("db_unique_violation", { table: "Membership" });
        throw ApiError.conflict("This account could not be linked to the organization.");
      }
      throw new Error(`Failed to create membership: ${membershipError.message}`);
    }

    logRegisterEvent("success", {});
    return { userId: user.id, organizationId: organization.id };
  } catch (e) {
    await rollbackPartialRegistration(admin, { authUserId, userId, organizationId });
    throw e;
  }
}
