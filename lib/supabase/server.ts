import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { CookieOptions } from "@supabase/ssr";
import type { Database } from "@/lib/supabase/database.types";
import { getSupabasePublishableKey, getSupabaseUrl } from "./env-public";

/**
 * User JWT + publishable key. Suitable for `auth.*` and for tenant queries **after RLS**
 * is enabled on app tables. Without RLS, prefer `getSupabaseAdminClient()` behind membership checks —
 * see `docs/supabase-client-audit.md`.
 */
export async function getSupabaseServerClient() {
  const cookieStore = await cookies();
  return createServerClient<Database>(getSupabaseUrl(), getSupabasePublishableKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options?: CookieOptions }[]) {
        for (const cookie of cookiesToSet) {
          try {
            cookieStore.set(cookie.name, cookie.value, cookie.options);
          } catch {
            // No-op in contexts where response cookie mutation is unavailable.
          }
        }
      },
    },
  });
}
