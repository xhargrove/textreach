import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { countSegmentMembers } from "@/lib/segments/segment-service";

type RouteContext = {
  params: Promise<{ organizationId: string; segmentId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, segmentId } = await context.params;
    await requireOrganizationMember(request, organizationId);
    const count = await countSegmentMembers(organizationId, segmentId);
    return NextResponse.json({ data: { count } });
  });
}
