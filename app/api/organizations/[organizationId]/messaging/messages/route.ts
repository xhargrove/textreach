import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { sendOutboundMessageBodySchema } from "@/lib/messaging/messaging-schemas";
import { sendOrgOutboundSms } from "@/lib/messaging/messaging-service";

type RouteContext = {
  params: Promise<{ organizationId: string }>;
};

/**
 * Single-recipient outbound SMS (real Twilio send). Bulk/campaign flows are out of scope.
 */
export async function POST(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const json: unknown = await request.json();
    const body = sendOutboundMessageBodySchema.parse(json);

    const result = await sendOrgOutboundSms(organizationId, {
      toE164: body.toE164,
      body: body.body,
      sendingPhoneNumberId: body.sendingPhoneNumberId,
    });

    return NextResponse.json(
      { data: { messageSid: result.messageSid } },
      { status: 201 },
    );
  });
}
