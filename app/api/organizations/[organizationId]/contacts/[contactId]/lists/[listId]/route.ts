import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { removeContactList } from "@/lib/contacts/contact-service";

type RouteContext = {
  params: Promise<{ organizationId: string; contactId: string; listId: string }>;
};

export async function DELETE(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, contactId, listId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const contact = await removeContactList(
      organizationId,
      contactId,
      listId,
    );

    return NextResponse.json({ data: { contact } });
  });
}
