import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { evaluateMessagingReadiness } from "@/lib/messaging/messaging-readiness";

type RouteContext = {
  params: Promise<{ organizationId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId } = await context.params;
    await requireOrganizationMember(request, organizationId);
    const url = new URL(request.url);
    const sendingPhoneNumberId =
      url.searchParams.get("sendingPhoneNumberId")?.trim() || null;
    const readiness = await evaluateMessagingReadiness(organizationId, {
      sendingPhoneNumberId,
    });
    return NextResponse.json({ data: readiness });
  });
}
