/**
 * Server-side Supabase configuration: re-exports public URL/key + **service role** (secret).
 * Client code must import only `./env-public`, never this module.
 */

export { getSupabasePublishableKey, getSupabaseUrl } from "./env-public";

export function getSupabaseServiceRoleKey(): string {
  const v = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!v) throw new Error("SUPABASE_SERVICE_ROLE_KEY is required.");
  return v;
}
