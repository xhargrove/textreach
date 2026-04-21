import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { createCampaignBodySchema } from "@/lib/campaigns/campaign-schemas";
import { createCampaign, listCampaigns } from "@/lib/campaigns/campaign-service";

type RouteContext = {
  params: Promise<{ organizationId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const url = new URL(request.url);
    const limit = Number(url.searchParams.get("limit") ?? "50");
    const cursor = url.searchParams.get("cursor") ?? undefined;
    const take = Number.isFinite(limit) ? Math.min(Math.max(limit, 1), 100) : 50;

    const result = await listCampaigns(organizationId, {
      take,
      cursor: cursor || undefined,
    });

    return NextResponse.json({ data: result });
  });
}

export async function POST(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const json: unknown = await request.json();
    const body = createCampaignBodySchema.parse(json);

    const campaign = await createCampaign(organizationId, {
      name: body.name,
      body: body.body,
      sendingPhoneNumberId: body.sendingPhoneNumberId,
      targetListIds: body.targetListIds,
      targetTagIds: body.targetTagIds,
      targetSegmentId: body.targetSegmentId,
    });

    return NextResponse.json({ data: { campaign } }, { status: 201 });
  });
}
