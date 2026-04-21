import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { createSegmentBodySchema } from "@/lib/segments/segment-route-schemas";
import {
  createSegment,
  listSegments,
  segmentToDto,
} from "@/lib/segments/segment-service";

type RouteContext = {
  params: Promise<{ organizationId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId } = await context.params;
    await requireOrganizationMember(request, organizationId);
    const rows = await listSegments(organizationId);
    return NextResponse.json({ data: { segments: rows } });
  });
}

export async function POST(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const json: unknown = await request.json();
    const body = createSegmentBodySchema.parse(json);
    const seg = await createSegment(organizationId, {
      name: body.name,
      definition: body.definition,
    });

    return NextResponse.json(
      { data: { segment: segmentToDto(seg) } },
      { status: 201 },
    );
  });
}
