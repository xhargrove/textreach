/* eslint-disable @typescript-eslint/no-explicit-any */
import { randomUUID } from "crypto";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabaseServerClient } from "@/lib/supabase/server";

function resolveDevImpersonationUserId(): string | null {
  // Never consult DEV_IMPERSONATE_* outside local development.
  if (process.env.NODE_ENV !== "development") {
    return null;
  }

  // Vercel: block production and preview even if NODE_ENV were mis-set.
  if (process.env.VERCEL_ENV === "production" || process.env.VERCEL_ENV === "preview") {
    return null;
  }

  // `next build` / production compilation phases — do not grant dev bypass.
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return null;
  }

  const impersonateId = process.env.DEV_IMPERSONATE_USER_ID?.trim();
  return impersonateId || null;
}

export async function getServerSessionUserId(): Promise<string | null> {
  const supabase = await getSupabaseServerClient();
  const admin = getSupabaseAdminClient() as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const resolvedAuthUser = user ?? session?.user ?? null;

  if (resolvedAuthUser) {
    const { data: byAuthId, error: byAuthIdError } = await admin
      .from("User")
      .select("id")
      .eq("supabaseAuthUserId", resolvedAuthUser.id)
      .maybeSingle();
    if (byAuthIdError) {
      throw new Error(
        `Failed to resolve user by supabaseAuthUserId: ${byAuthIdError.message}`,
      );
    }

    const localUser =
      byAuthId ??
      (resolvedAuthUser.email
        ? (
            await admin
              .from("User")
              .select("id")
              .eq("email", resolvedAuthUser.email.toLowerCase())
              .maybeSingle()
          ).data
        : null);
    if (localUser) {
      return localUser.id;
    }

    // Self-heal mapping drift: if auth user exists but local row is missing,
    // create the app-local User row so dashboard/org auth can proceed.
    const nowIso = new Date().toISOString();
    const { data: created } = await admin
      .from("User")
      .insert({
        id: randomUUID(),
        supabaseAuthUserId: resolvedAuthUser.id,
        email: resolvedAuthUser.email?.toLowerCase() ?? null,
        name:
          (typeof resolvedAuthUser.user_metadata?.name === "string"
            ? resolvedAuthUser.user_metadata.name
            : null) ?? null,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .select("id")
      .maybeSingle();
    if (created?.id) {
      return created.id;
    }
  }
  return resolveDevImpersonationUserId();
}

/**
 * Resolve the authenticated TextReach user id for this HTTP request.
 *
 * Real Auth: NextAuth session (credentials provider) is the primary source.
 * Development fallback: DEV_IMPERSONATE_USER_ID (local dev only) when no session exists.
 */
export async function getSessionUserId(_request: Request): Promise<string | null> {
  void _request;
  return getServerSessionUserId();
}
