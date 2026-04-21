import { beforeEach, describe, expect, it, vi } from "vitest";
import { CampaignSendJobStatus } from "@/app/generated/prisma/enums";

const { maybeSingleMock, updateSelectMock } = vi.hoisted(() => ({
  maybeSingleMock: vi.fn(),
  updateSelectMock: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: vi.fn(() => ({
    from: (table: string) => {
      if (table !== "CampaignSendJob") return {};
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn(() => ({
              limit: vi.fn(() => ({ maybeSingle: maybeSingleMock })),
            })),
          })),
        })),
        update: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({ select: updateSelectMock })),
          })),
        })),
      };
    },
  })),
}));

vi.mock("@/lib/campaigns/campaign-launch-execution", () => ({
  abortCampaignLaunchAsFailed: vi.fn(),
  executeCampaignTwilioSendPhase: vi.fn(),
  finalizeCampaignLaunchSuccess: vi.fn(),
}));

vi.mock("@/lib/campaigns/campaign-errors", () => ({
  formatOutboundSendFailure: vi.fn((e: unknown) =>
    e instanceof Error ? e.message : String(e),
  ),
}));

import { claimNextPendingCampaignSendJob } from "@/lib/campaigns/campaign-send-job-service";

describe("claimNextPendingCampaignSendJob", () => {
  beforeEach(() => {
    maybeSingleMock.mockReset();
    updateSelectMock.mockReset();
  });

  it("only allows one winner across two concurrent claim attempts", async () => {
    let pending = true;
    maybeSingleMock.mockImplementation(async () =>
      pending
        ? {
            data: {
              id: "job-1",
              campaignId: "camp-1",
              organizationId: "org-1",
              attemptCount: 0,
              status: CampaignSendJobStatus.PENDING,
              startedAt: null,
            },
          }
        : { data: null },
    );
    updateSelectMock.mockImplementation(async () => {
      if (!pending) return { data: [] };
      pending = false;
      return {
        data: [
          {
            id: "job-1",
            status: CampaignSendJobStatus.RUNNING,
          },
        ],
      };
    });

    const [a, b] = await Promise.all([
      claimNextPendingCampaignSendJob(),
      claimNextPendingCampaignSendJob(),
    ]);
    const winners = [a, b].filter(Boolean);
    expect(winners).toHaveLength(1);
    expect(winners[0]?.id).toBe("job-1");
  });
});
