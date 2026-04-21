import { describe, expect, it, vi } from "vitest";
import { CampaignStatus } from "@/app/generated/prisma/enums";
import { ApiError } from "@/lib/api/errors";

const { campaignMaybeSingleMock } = vi.hoisted(() => ({
  campaignMaybeSingleMock: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: vi.fn(() => ({
    from: (table: string) => {
      if (table !== "Campaign") return {};
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({ maybeSingle: campaignMaybeSingleMock })),
          })),
        })),
      };
    },
  })),
}));

vi.mock("@/lib/messaging/messaging-readiness", () => ({
  evaluateMessagingReadiness: vi.fn(),
}));

vi.mock("@/lib/campaigns/campaign-launch-execution", () => ({
  claimCampaignLaunchAndCreateOutboundRecords: vi.fn(),
  reconcileStuckCampaignLaunch: vi.fn(),
}));

vi.mock("@/lib/campaigns/resolve-recipients", () => ({
  resolveCampaignRecipientContactIds: vi.fn(),
}));

vi.mock("@/lib/campaigns/campaign-send-job-service", () => ({
  getCampaignSendJobById: vi.fn(),
}));

import { launchCampaign } from "@/lib/campaigns/campaign-service";

describe("launchCampaign duplicate behavior", () => {
  it("blocks duplicate active launch when campaign is already SENDING", async () => {
    campaignMaybeSingleMock.mockResolvedValueOnce({
      data: {
        id: "camp-1",
        organizationId: "org-1",
        status: CampaignStatus.SENDING,
        targetListIds: [],
        targetTagIds: [],
        targetSegmentId: null,
      },
      error: null,
    });

    await expect(launchCampaign("org-1", "camp-1")).rejects.toMatchObject({
      status: 409,
      code: "CONFLICT",
    } satisfies Partial<ApiError>);
  });
});
