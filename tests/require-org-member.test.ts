import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/errors";

const { maybeSingleMock, eqMock, getSessionUserIdMock } = vi.hoisted(() => ({
  maybeSingleMock: vi.fn(),
  eqMock: vi.fn(),
  getSessionUserIdMock: vi.fn(),
}));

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

vi.mock("@/lib/auth/session", () => ({
  getSessionUserId: getSessionUserIdMock,
}));

import { requireOrganizationMember } from "@/lib/auth/require-org-member";

describe("requireOrganizationMember", () => {
  it("throws 401 when no session user", async () => {
    getSessionUserIdMock.mockResolvedValueOnce(null);

    await expect(
      requireOrganizationMember(new Request("http://localhost"), "org-1"),
    ).rejects.toMatchObject({ status: 401, code: "UNAUTHORIZED" } satisfies Partial<ApiError>);
  });

  it("throws 403 when user is not org member", async () => {
    getSessionUserIdMock.mockResolvedValueOnce("user-1");
    maybeSingleMock.mockResolvedValueOnce({ data: null, error: null });

    await expect(
      requireOrganizationMember(new Request("http://localhost"), "org-1"),
    ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" } satisfies Partial<ApiError>);
  });

  it("returns user/org access when membership exists", async () => {
    getSessionUserIdMock.mockResolvedValueOnce("user-1");
    maybeSingleMock.mockResolvedValueOnce({ data: { userId: "user-1" }, error: null });

    await expect(
      requireOrganizationMember(new Request("http://localhost"), "org-1"),
    ).resolves.toEqual({ userId: "user-1", organizationId: "org-1" });
  });
});
