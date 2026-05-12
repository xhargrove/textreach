import "server-only";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

/** Org name for dashboard chrome — call only after membership is verified. */
export async function fetchOrganizationDisplayName(
  organizationId: string,
): Promise<string | null> {
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from("Organization")
    .select("name")
    .eq("id", organizationId)
    .maybeSingle();

  if (error) {
    return null;
  }
  return data?.name ?? null;
}
