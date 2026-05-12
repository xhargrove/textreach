import { describe, expect, it, vi } from "vitest";

const maybeSingleMock = vi.fn();
const eqMock = vi.fn();

vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: vi.fn(() => ({
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: eqMock,
      })),
    })),
  })),
}));

eqMock.mockImplementation(() => ({ eq: eqMock, maybeSingle: maybeSingleMock }));

import { verifyOrgMembership } from "@/lib/auth/org-membership";

describe("verifyOrgMembership", () => {
  it("returns true when membership row exists", async () => {
    maybeSingleMock.mockResolvedValueOnce({
      data: { userId: "user-1" },
      error: null,
    });

    await expect(
      verifyOrgMembership("user-1", "org-a"),
    ).resolves.toBe(true);
  });

  it("returns false when user has no membership for that organization", async () => {
    maybeSingleMock.mockResolvedValueOnce({ data: null, error: null });

    await expect(
      verifyOrgMembership("user-1", "org-b"),
    ).resolves.toBe(false);
  });

  it("throws when Supabase returns an error (fail closed)", async () => {
    maybeSingleMock.mockResolvedValueOnce({
      data: null,
      error: { message: "connection refused" },
    });

    await expect(verifyOrgMembership("user-1", "org-a")).rejects.toThrow(
      /Failed to verify organization membership/,
    );
  });
});
