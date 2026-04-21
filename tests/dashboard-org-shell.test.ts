import { describe, expect, it } from "vitest";
import { resolveDashboardOrgShellAccess } from "@/lib/auth/dashboard-org-shell";

describe("resolveDashboardOrgShellAccess", () => {
  it("redirects unauthenticated users to sign-in with next=/dashboard/:org/contacts", () => {
    const orgId = "org_test_1";
    const r = resolveDashboardOrgShellAccess({
      organizationId: orgId,
      userId: null,
      isMember: false,
    });
    expect(r.kind).toBe("redirect_sign_in");
    if (r.kind === "redirect_sign_in") {
      expect(r.href).toContain("/auth/sign-in?");
      expect(r.href).toContain(
        `next=${encodeURIComponent(`/dashboard/${orgId}/contacts`)}`,
      );
    }
  });

  it("ignores isMember when userId is null (membership not consulted)", () => {
    const r = resolveDashboardOrgShellAccess({
      organizationId: "org_x",
      userId: null,
      isMember: true,
    });
    expect(r.kind).toBe("redirect_sign_in");
  });

  it("redirects authenticated non-members to /dashboard", () => {
    const r = resolveDashboardOrgShellAccess({
      organizationId: "org_x",
      userId: "user_1",
      isMember: false,
    });
    expect(r).toEqual({
      kind: "redirect_not_member",
      href: "/dashboard",
    });
  });

  it("allows authenticated members", () => {
    const r = resolveDashboardOrgShellAccess({
      organizationId: "org_x",
      userId: "user_1",
      isMember: true,
    });
    expect(r).toEqual({ kind: "allow" });
  });
});
