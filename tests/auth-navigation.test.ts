import { describe, expect, it } from "vitest";
import { authPageRedirect, dashboardEntryRedirect } from "@/lib/auth/auth-navigation";

describe("dashboard/auth routing decisions", () => {
  it("redirects unauthenticated dashboard entry to sign-in", () => {
    expect(
      dashboardEntryRedirect({ userId: null, firstOrganizationId: null }),
    ).toBe("/auth/sign-in?next=%2Fdashboard");
  });

  it("redirects authenticated dashboard entry to first org", () => {
    expect(
      dashboardEntryRedirect({ userId: "u-1", firstOrganizationId: "org-1" }),
    ).toBe("/dashboard/org-1/contacts");
  });

  it("keeps dashboard page rendered if authenticated user has no membership", () => {
    expect(
      dashboardEntryRedirect({ userId: "u-1", firstOrganizationId: null }),
    ).toBeNull();
  });

  it("redirects signed-in users away from auth pages", () => {
    expect(authPageRedirect({ userId: "u-1", nextPath: "/dashboard/org-9/contacts" })).toBe(
      "/dashboard/org-9/contacts",
    );
  });

  it("does not redirect signed-out users from auth pages", () => {
    expect(authPageRedirect({ userId: null, nextPath: "/dashboard" })).toBeNull();
  });
});
