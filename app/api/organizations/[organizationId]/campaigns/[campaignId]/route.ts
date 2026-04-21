import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { ApiError } from "@/lib/api/errors";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { updateCampaignBodySchema } from "@/lib/campaigns/campaign-schemas";
import { getCampaign, updateCampaign } from "@/lib/campaigns/campaign-service";

type RouteContext = {
  params: Promise<{ organizationId: string; campaignId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, campaignId } = await context.params;
    await requireOrganizationMember(request, organizationId);
    const campaign = await getCampaign(organizationId, campaignId, {
      detail: true,
    });
    if (!campaign) {
      throw ApiError.notFound("Campaign not found");
    }
    return NextResponse.json({ data: { campaign } });
  });
}

export async function PATCH(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, campaignId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const json: unknown = await request.json();
    const body = updateCampaignBodySchema.parse(json);

    const campaign = await updateCampaign(organizationId, campaignId, {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.body !== undefined ? { body: body.body } : {}),
      ...(body.sendingPhoneNumberId !== undefined
        ? { sendingPhoneNumberId: body.sendingPhoneNumberId }
        : {}),
      ...(body.targetListIds !== undefined
        ? { targetListIds: body.targetListIds }
        : {}),
      ...(body.targetTagIds !== undefined
        ? { targetTagIds: body.targetTagIds }
        : {}),
      ...(body.targetSegmentId !== undefined
        ? { targetSegmentId: body.targetSegmentId }
        : {}),
    });

    return NextResponse.json({ data: { campaign } });
  });
}
