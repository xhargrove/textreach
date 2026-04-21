import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { updateSegmentBodySchema } from "@/lib/segments/segment-route-schemas";
import {
  deleteSegment,
  getSegment,
  segmentToDto,
  updateSegment,
} from "@/lib/segments/segment-service";
import { ApiError } from "@/lib/api/errors";

type RouteContext = {
  params: Promise<{ organizationId: string; segmentId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, segmentId } = await context.params;
    await requireOrganizationMember(request, organizationId);
    const seg = await getSegment(organizationId, segmentId);
    if (!seg) {
      throw ApiError.notFound("Segment not found");
    }
    return NextResponse.json({ data: { segment: segmentToDto(seg) } });
  });
}

export async function PATCH(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, segmentId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const json: unknown = await request.json();
    const body = updateSegmentBodySchema.parse(json);
    const seg = await updateSegment(organizationId, segmentId, body);
    return NextResponse.json({ data: { segment: segmentToDto(seg) } });
  });
}

export async function DELETE(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, segmentId } = await context.params;
    await requireOrganizationMember(request, organizationId);
    await deleteSegment(organizationId, segmentId);
    return new NextResponse(null, { status: 204 });
  });
}
