import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { ApiError } from "@/lib/api/errors";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { updateSendingPhoneBodySchema } from "@/lib/messaging/messaging-schemas";
import {
  deleteSendingPhoneNumber,
  getSendingPhoneNumber,
  updateSendingPhoneNumber,
} from "@/lib/messaging/messaging-service";

type RouteContext = {
  params: Promise<{ organizationId: string; phoneNumberId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, phoneNumberId } = await context.params;
    await requireOrganizationMember(request, organizationId);
    const phoneNumber = await getSendingPhoneNumber(
      organizationId,
      phoneNumberId,
    );
    if (!phoneNumber) {
      throw ApiError.notFound("Phone number not found");
    }
    return NextResponse.json({ data: { phoneNumber } });
  });
}

export async function PATCH(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, phoneNumberId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const json: unknown = await request.json();
    const body = updateSendingPhoneBodySchema.parse(json);

    const phoneNumber = await updateSendingPhoneNumber(
      organizationId,
      phoneNumberId,
      {
        ...(body.e164 !== undefined ? { e164Raw: body.e164 } : {}),
        ...(body.label !== undefined ? { label: body.label } : {}),
        ...(body.twilioSid !== undefined ? { twilioSid: body.twilioSid } : {}),
        ...(body.isDefault !== undefined ? { isDefault: body.isDefault } : {}),
      },
    );

    return NextResponse.json({ data: { phoneNumber } });
  });
}

export async function DELETE(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, phoneNumberId } = await context.params;
    await requireOrganizationMember(request, organizationId);
    await deleteSendingPhoneNumber(organizationId, phoneNumberId);
    return new NextResponse(null, { status: 204 });
  });
}
