import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { previewRecipientsBodySchema } from "@/lib/campaigns/campaign-schemas";
import { previewCampaignRecipientCount } from "@/lib/campaigns/campaign-service";

type RouteContext = {
  params: Promise<{ organizationId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const json: unknown = await request.json();
    const body = previewRecipientsBodySchema.parse(json);

    const result = await previewCampaignRecipientCount(organizationId, {
      targetListIds: body.targetListIds,
      targetTagIds: body.targetTagIds,
      targetSegmentId: body.targetSegmentId ?? null,
    });

    return NextResponse.json({ data: result });
  });
}
