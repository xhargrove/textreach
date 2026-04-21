import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { listSegmentMembers } from "@/lib/segments/segment-service";

type RouteContext = {
  params: Promise<{ organizationId: string; segmentId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, segmentId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const url = new URL(request.url);
    const limit = Number(url.searchParams.get("limit") ?? "50");
    const cursor = url.searchParams.get("cursor") ?? undefined;
    const take = Number.isFinite(limit) ? Math.min(Math.max(limit, 1), 100) : 50;

    const result = await listSegmentMembers(organizationId, segmentId, {
      take,
      cursor: cursor || undefined,
    });

    return NextResponse.json({ data: result });
  });
}
