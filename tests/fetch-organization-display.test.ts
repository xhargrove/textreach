import { describe, expect, it, vi } from "vitest";

const maybeSingleMock = vi.fn();

vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: vi.fn(() => ({
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: maybeSingleMock,
        })),
      })),
    })),
  })),
}));

import { fetchOrganizationDisplayName } from "@/lib/auth/fetch-organization-display";

describe("fetchOrganizationDisplayName", () => {
  it("returns organization name when row exists", async () => {
    maybeSingleMock.mockResolvedValueOnce({
      data: { name: "Acme SMS" },
      error: null,
    });

    await expect(
      fetchOrganizationDisplayName("org-cuid-1"),
    ).resolves.toBe("Acme SMS");
  });

  it("returns null when query errors", async () => {
    maybeSingleMock.mockResolvedValueOnce({
      data: null,
      error: { message: "timeout" },
    });

    await expect(fetchOrganizationDisplayName("org-x")).resolves.toBeNull();
  });

  it("returns null when row missing", async () => {
    maybeSingleMock.mockResolvedValueOnce({ data: null, error: null });

    await expect(fetchOrganizationDisplayName("org-x")).resolves.toBeNull();
  });
});
