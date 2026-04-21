import { describe, expect, it } from "vitest";
import {
  CAMPAIGN_AUDIENCE_REQUIRED_MESSAGE,
  hasAudienceSelection,
} from "@/lib/campaigns/campaign-audience";
import { previewCampaignRecipientCount } from "@/lib/campaigns/campaign-service";

describe("hasAudienceSelection", () => {
  it("is false when nothing is selected", () => {
    expect(
      hasAudienceSelection({
        targetListIds: [],
        targetTagIds: [],
        targetSegmentId: null,
      }),
    ).toBe(false);
  });

  it("is true when a list is selected", () => {
    expect(
      hasAudienceSelection({
        targetListIds: ["a"],
        targetTagIds: [],
        targetSegmentId: null,
      }),
    ).toBe(true);
  });

  it("is true when segment id is non-empty", () => {
    expect(
      hasAudienceSelection({
        targetListIds: [],
        targetTagIds: [],
        targetSegmentId: "seg-1",
      }),
    ).toBe(true);
  });
});

describe("previewCampaignRecipientCount", () => {
  it("rejects empty audience with the shared user message", async () => {
    await expect(
      previewCampaignRecipientCount("org-1", {
        targetListIds: [],
        targetTagIds: [],
        targetSegmentId: null,
      }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: CAMPAIGN_AUDIENCE_REQUIRED_MESSAGE,
    });
  });
});
