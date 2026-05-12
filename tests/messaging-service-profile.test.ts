import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/errors";

const { upsertChainMock } = vi.hoisted(() => ({
  upsertChainMock: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: vi.fn(() => ({
    from: () => ({
      upsert: upsertChainMock,
    }),
  })),
}));

import { updateMessagingProfile } from "@/lib/messaging/messaging-service";

describe("updateMessagingProfile", () => {
  it("throws BAD_REQUEST for non-MG messagingServiceSid", async () => {
    await expect(
      updateMessagingProfile("org-1", { messagingServiceSid: "PNaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      status: 400,
    } satisfies Partial<ApiError>);
  });

  it("upserts valid MG sid", async () => {
    const sid = `MG${"b".repeat(32)}`;
    upsertChainMock.mockReturnValue({
      select: () => ({
        single: async () => ({
          data: { messagingServiceSid: sid },
          error: null,
        }),
      }),
    });

    const profile = await updateMessagingProfile("org-1", { messagingServiceSid: sid });
    expect(profile.messagingServiceSid).toBe(sid);
  });
});
