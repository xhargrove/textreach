import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { launchCampaign } from "@/lib/campaigns/campaign-service";

type RouteContext = {
  params: Promise<{ organizationId: string; campaignId: string }>;
};

/** Allow long synchronous send loops on hosts that honor this (e.g. Vercel). */
export const maxDuration = 300;

/**
 * Immediate launch (no scheduler). Transitions DRAFT → SENDING → SENT or DRAFT → FAILED.
 * Response includes `idempotentReplay` when the campaign was already terminal (safe retry).
 */
export async function POST(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, campaignId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const { campaign, idempotentReplay } = await launchCampaign(
      organizationId,
      campaignId,
    );

    return NextResponse.json({
      data: { campaign, idempotentReplay },
    });
  });
}
