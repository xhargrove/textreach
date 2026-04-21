import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { createContactBodySchema } from "@/lib/contacts/schemas";
import { createContact, listContacts } from "@/lib/contacts/contact-service";

type RouteContext = {
  params: Promise<{ organizationId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const url = new URL(request.url);
    const includeArchived = url.searchParams.get("includeArchived") === "true";
    const limit = Number(url.searchParams.get("limit") ?? "50");
    const cursor = url.searchParams.get("cursor") ?? undefined;

    const result = await listContacts(organizationId, {
      includeArchived,
      limit: Number.isFinite(limit) ? limit : 50,
      cursor: cursor || undefined,
    });

    return NextResponse.json({ data: result });
  });
}

export async function POST(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const json: unknown = await request.json();
    const body = createContactBodySchema.parse(json);
    const contact = await createContact(organizationId, body);

    return NextResponse.json({ data: { contact } }, { status: 201 });
  });
}
