/**
 * Supabase URL + anon/publishable key only (`NEXT_PUBLIC_*`).
 * Safe for **client bundles** (`lib/supabase/browser.ts`). Do not import server-only `config.ts`
 * from Client Components — it reads `SUPABASE_SERVICE_ROLE_KEY`.
 *
 * NOTE: In Next.js client bundles, env access must use static `process.env.NEXT_PUBLIC_*` dot access.
 */

export function getSupabaseUrl(): string {
  const v = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!v) throw new Error("NEXT_PUBLIC_SUPABASE_URL is required.");
  return v;
}

export function getSupabasePublishableKey(): string {
  const fromNewName = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (fromNewName) {
    return fromNewName;
  }
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (anon) return anon;
  throw new Error(
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY) is required.",
  );
}
