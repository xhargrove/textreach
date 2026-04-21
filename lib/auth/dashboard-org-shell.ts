/**
 * Pure access decision for `app/dashboard/[organizationId]/layout.tsx`.
 * Keeps redirect rules testable without rendering the App Router layout.
 */

export type DashboardOrgShellDecision =
  | {
      kind: "redirect_sign_in";
      /** Full path including query for `next` */
      href: string;
    }
  | { kind: "redirect_not_member"; href: "/dashboard" }
  | { kind: "allow" };

/**
 * @param userId — null when unauthenticated (membership must not be consulted by callers).
 * @param isMember — result of `verifyOrgMembership` when `userId` is non-null; ignored when `userId` is null.
 */
export function resolveDashboardOrgShellAccess(input: {
  organizationId: string;
  userId: string | null;
  isMember: boolean;
}): DashboardOrgShellDecision {
  const { organizationId, userId, isMember } = input;
  if (!userId) {
    return {
      kind: "redirect_sign_in",
      href: `/auth/sign-in?next=${encodeURIComponent(`/dashboard/${organizationId}/contacts`)}`,
    };
  }
  if (!isMember) {
    return { kind: "redirect_not_member", href: "/dashboard" };
  }
  return { kind: "allow" };
}
