import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { assignListBodySchema } from "@/lib/contacts/schemas";
import { assignContactList } from "@/lib/contacts/contact-service";

type RouteContext = {
  params: Promise<{ organizationId: string; contactId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, contactId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const json: unknown = await request.json();
    const { listId } = assignListBodySchema.parse(json);
    const contact = await assignContactList(
      organizationId,
      contactId,
      listId,
    );

    return NextResponse.json({ data: { contact } });
  });
}
