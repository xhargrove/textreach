import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { removeContactTag } from "@/lib/contacts/contact-service";

type RouteContext = {
  params: Promise<{ organizationId: string; contactId: string; tagId: string }>;
};

export async function DELETE(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, contactId, tagId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const contact = await removeContactTag(
      organizationId,
      contactId,
      tagId,
    );

    return NextResponse.json({ data: { contact } });
  });
}
