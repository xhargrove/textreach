/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { runApi } from "@/lib/api/route-handler";
import { requireOrganizationMember } from "@/lib/auth/require-org-member";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

type RouteContext = {
  params: Promise<{ organizationId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  return runApi(async () => {
    const { organizationId } = await context.params;
    await requireOrganizationMember(request, organizationId);

    const supabase = getSupabaseAdminClient() as any;
    const { data, error } = await supabase
      .from("List")
      .select("id,name")
      .eq("organizationId", organizationId)
      .order("name", { ascending: true });
    if (error) {
      throw new Error(`Failed to load lists: ${error.message}`);
    }
    const lists = (data ?? []).map((row: { id: string; name: string }) => ({
      id: row.id,
      name: row.name,
    }));

    return NextResponse.json({ data: { lists } });
  });
}
