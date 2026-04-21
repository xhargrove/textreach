import { NextResponse } from "next/server";

export const runtime = "nodejs";
import { runApi } from "@/lib/api/route-handler";
import { ApiError } from "@/lib/api/errors";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { executeContactCsvImport } from "@/lib/contacts/contact-import-service";
import { readCsvImportForm } from "@/lib/contacts/import-multipart";

type RouteContext = {
  params: Promise<{ organizationId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const { csvText, mappingJson } = await readCsvImportForm(request);
    if (mappingJson === undefined) {
      throw ApiError.badRequest(
        'Field "mapping" (JSON) is required for import execution so column mapping matches the preview step.',
      );
    }

    const result = await executeContactCsvImport({
      organizationId,
      csvText,
      mappingJson,
    });

    return NextResponse.json({ data: result });
  });
}
