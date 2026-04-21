import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { assignTagBodySchema } from "@/lib/contacts/schemas";
import { assignContactTag } from "@/lib/contacts/contact-service";

type RouteContext = {
  params: Promise<{ organizationId: string; contactId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId, contactId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const json: unknown = await request.json();
    const { tagId } = assignTagBodySchema.parse(json);
    const contact = await assignContactTag(
      organizationId,
      contactId,
      tagId,
    );

    return NextResponse.json({ data: { contact } });
  });
}
