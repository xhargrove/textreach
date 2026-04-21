export function getSupabaseUrl(): string {
  // NOTE: In Next.js client bundles, env access must be static (dot access),
  // not dynamic indexing, or values won't be inlined.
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

export function getSupabaseServiceRoleKey(): string {
  const v = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!v) throw new Error("SUPABASE_SERVICE_ROLE_KEY is required.");
  return v;
}
