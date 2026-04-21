import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { ApiError } from "@/lib/api/errors";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { getSmsConversationThread } from "@/lib/inbox/sms-inbox-service";

type RouteContext = {
  params: Promise<{ organizationId: string; conversationId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, conversationId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const url = new URL(request.url);
    const limit = Number(url.searchParams.get("limit") ?? "50");
    const beforeCreatedAt =
      url.searchParams.get("beforeCreatedAt") ?? undefined;
    const take = Number.isFinite(limit) ? Math.min(Math.max(limit, 1), 100) : 50;

    const thread = await getSmsConversationThread(organizationId, conversationId, {
      take,
      beforeCreatedAt: beforeCreatedAt || undefined,
    });
    if (!thread) {
      throw ApiError.notFound("Conversation not found");
    }

    return NextResponse.json({ data: thread });
  });
}
