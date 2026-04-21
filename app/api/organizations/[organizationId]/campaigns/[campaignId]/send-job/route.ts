import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { getLatestCampaignSendJobForCampaign } from "@/lib/campaigns/campaign-send-job-service";

type RouteContext = {
  params: Promise<{ organizationId: string; campaignId: string }>;
};

/**
 * Latest CampaignSendJob for this campaign (ops / UI polling). Nullable if none.
 */
export async function GET(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, campaignId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const job = await getLatestCampaignSendJobForCampaign(
      organizationId,
      campaignId,
    );
    return NextResponse.json({ data: { job } });
  });
}
