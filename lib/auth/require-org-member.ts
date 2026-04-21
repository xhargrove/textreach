import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api/errors";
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

  const membership = await prisma.membership.findUnique({
    where: {
      userId_organizationId: { userId, organizationId },
    },
  });

  if (!membership) {
    throw ApiError.forbidden("Not a member of this organization");
  }

  return { userId, organizationId };
}
