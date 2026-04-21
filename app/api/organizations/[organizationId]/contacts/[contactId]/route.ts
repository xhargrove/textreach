import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { updateContactBodySchema } from "@/lib/contacts/schemas";
import { getContact, updateContact } from "@/lib/contacts/contact-service";

type RouteContext = {
  params: Promise<{ organizationId: string; contactId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, contactId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const url = new URL(request.url);
    const includeArchived = url.searchParams.get("includeArchived") === "true";

    const contact = await getContact(
      organizationId,
      contactId,
      includeArchived,
    );
    return NextResponse.json({ data: { contact } });
  });
}

export async function PATCH(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, contactId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const json: unknown = await request.json();
    const body = updateContactBodySchema.parse(json);
    const contact = await updateContact(organizationId, contactId, body);

    return NextResponse.json({ data: { contact } });
  });
}
