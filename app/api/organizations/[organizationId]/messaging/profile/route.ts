import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { updateMessagingProfileBodySchema } from "@/lib/messaging/messaging-schemas";
import {
  getMessagingProfile,
  updateMessagingProfile,
} from "@/lib/messaging/messaging-service";

type RouteContext = {
  params: Promise<{ organizationId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId } = await context.params;
    await requireOrganizationMember(request, organizationId);
    const profile = await getMessagingProfile(organizationId);
    return NextResponse.json({ data: { profile } });
  });
}

export async function PATCH(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const json: unknown = await request.json();
    const body = updateMessagingProfileBodySchema.parse(json);

    const profile = await updateMessagingProfile(organizationId, {
      messagingServiceSid: body.messagingServiceSid,
    });

    return NextResponse.json({ data: { profile } });
  });
}
