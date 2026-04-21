import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { replySmsConversationBodySchema } from "@/lib/inbox/inbox-schemas";
import {
  getSmsConversationForOrg,
  replyToSmsConversation,
} from "@/lib/inbox/sms-inbox-service";

type RouteContext = {
  params: Promise<{ organizationId: string; conversationId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, conversationId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const json: unknown = await request.json();
    const body = replySmsConversationBodySchema.parse(json);

    await replyToSmsConversation(organizationId, conversationId, {
      body: body.body,
      sendingPhoneNumberId: body.sendingPhoneNumberId,
    });

    const conversation = await getSmsConversationForOrg(
      organizationId,
      conversationId,
    );

    return NextResponse.json(
      { data: { conversation } },
      { status: 201 },
    );
  });
}
