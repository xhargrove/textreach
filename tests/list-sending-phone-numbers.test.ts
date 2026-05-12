import { describe, expect, it, vi } from "vitest";

const selectChainMock = vi.fn();

vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: vi.fn(() => ({
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          order: vi.fn(() => selectChainMock()),
        })),
      })),
    })),
  })),
}));

import { listSendingPhoneNumbers } from "@/lib/messaging/messaging-service";

describe("listSendingPhoneNumbers", () => {
  it("returns empty array when Supabase returns null data with no error", async () => {
    selectChainMock.mockResolvedValueOnce({
      data: null,
      error: null,
    });

    await expect(listSendingPhoneNumbers("org-1")).resolves.toEqual([]);
  });

  it("maps rows when data is present", async () => {
    selectChainMock.mockResolvedValueOnce({
      data: [
        {
          id: "pn-1",
          organizationId: "org-1",
          e164: "+15550001111",
          label: "Main",
          twilioSid: null,
          isDefault: true,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      error: null,
    });

    const list = await listSendingPhoneNumbers("org-1");
    expect(list).toHaveLength(1);
    expect(list[0]?.e164).toBe("+15550001111");
    expect(list[0]?.isDefault).toBe(true);
  });
});
