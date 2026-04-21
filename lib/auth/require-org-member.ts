import { ApiError } from "@/lib/api/errors";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSessionUserId } from "./session";

export type OrgAccess = {
  userId: string;
  organizationId: string;
};

/**
 * Ensures the caller is authenticated and has a Membership row for the org.
 * All tenant-scoped APIs should call this before touching org data.
 */
export async function requireOrganizationMember(
  request: Request,
  organizationId: string,
): Promise<OrgAccess> {
  const userId = await getSessionUserId(request);
  if (!userId) {
    throw ApiError.unauthorized();
  }

  const supabase = getSupabaseAdminClient();
  const { data: membership, error } = await supabase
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

  if (!membership) {
    throw ApiError.forbidden("Not a member of this organization");
  }

  return { userId, organizationId };
}
