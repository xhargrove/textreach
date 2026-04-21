import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { createSendingPhoneBodySchema } from "@/lib/messaging/messaging-schemas";
import {
  createSendingPhoneNumber,
  listSendingPhoneNumbers,
} from "@/lib/messaging/messaging-service";

type RouteContext = {
  params: Promise<{ organizationId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId } = await context.params;
    await requireOrganizationMember(request, organizationId);
    const phoneNumbers = await listSendingPhoneNumbers(organizationId);
    return NextResponse.json({ data: { phoneNumbers } });
  });
}

export async function POST(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const json: unknown = await request.json();
    const body = createSendingPhoneBodySchema.parse(json);

    const phoneNumber = await createSendingPhoneNumber(organizationId, {
      e164Raw: body.e164,
      label: body.label,
      twilioSid: body.twilioSid,
      isDefault: body.isDefault,
    });

    return NextResponse.json(
      { data: { phoneNumber } },
      { status: 201 },
    );
  });
}
