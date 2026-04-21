import { getSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Returns true if the user has a Membership row for this organization.
 * Throws on database errors (fail closed).
 */
export async function verifyOrgMembership(
  userId: string,
  organizationId: string,
): Promise<boolean> {
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from("Membership")
    .select("userId")
    .eq("userId", userId)
    .eq("organizationId", organizationId)
    .maybeSingle();

  if (error) {
    throw new Error(
      `Failed to verify organization membership: ${error.message}`,
    );
  }

  return Boolean(data);
}
