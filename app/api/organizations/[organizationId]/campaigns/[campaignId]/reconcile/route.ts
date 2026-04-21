import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { reconcileCampaignLaunch } from "@/lib/campaigns/campaign-service";

type RouteContext = {
  params: Promise<{ organizationId: string; campaignId: string }>;
};

/**
 * Finishes SENDING → SENT when there are no PENDING outbound rows (process died after sends).
 * Does not invoke Twilio. 409 if any CampaignMessage is still PENDING.
 */
export async function POST(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, campaignId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const result = await reconcileCampaignLaunch(organizationId, campaignId);

    return NextResponse.json({ data: result });
  });
}
