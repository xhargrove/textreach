import { ContactStatus } from "@/lib/enums/canonical";
import { ApiError } from "@/lib/api/errors";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  getSegment,
  parseSegmentDefinition,
  resolveSegmentContacts,
} from "@/lib/segments/segment-service";

export type CampaignTargetSnapshot = {
  targetListIds: string[];
  targetTagIds: string[];
  targetSegmentId: string | null;
};

/**
 * Union of contacts from lists, tags, and/or segment definition, then filtered to
 * org-scoped, non-archived, ACTIVE recipients only (canonical SMS eligibility).
 */
export async function resolveCampaignRecipientContactIds(
  organizationId: string,
  targets: CampaignTargetSnapshot,
): Promise<string[]> {
  const ids = new Set<string>();
  const supabase = getSupabaseAdminClient();

  for (const listId of targets.targetListIds) {
    const { data: list } = await supabase
      .from("List")
      .select("id")
      .eq("id", listId)
      .eq("organizationId", organizationId)
      .maybeSingle();
    if (!list) {
      throw ApiError.badRequest(`Unknown list for this organization: ${listId}`);
    }
    const { data: rowsRaw, error } = await supabase
      .from("ContactOnList")
      .select("contactId")
      .eq("listId", listId);
    if (error) {
      throw new Error(`Failed resolving list contacts: ${error.message}`);
    }
    const rows = rowsRaw ?? [];
    for (const r of rows) {
      ids.add(r.contactId);
    }
  }

  for (const tagId of targets.targetTagIds) {
    const { data: tag } = await supabase
      .from("Tag")
      .select("id")
      .eq("id", tagId)
      .eq("organizationId", organizationId)
      .maybeSingle();
    if (!tag) {
      throw ApiError.badRequest(`Unknown tag for this organization: ${tagId}`);
    }
    const { data: rowsRaw, error } = await supabase
      .from("ContactOnTag")
      .select("contactId")
      .eq("tagId", tagId);
    if (error) {
      throw new Error(`Failed resolving tag contacts: ${error.message}`);
    }
    const rows = rowsRaw ?? [];
    for (const r of rows) {
      ids.add(r.contactId);
    }
  }

  const segmentId = targets.targetSegmentId?.trim() ?? "";
  if (segmentId) {
    const seg = await getSegment(organizationId, segmentId);
    if (!seg) {
      throw ApiError.badRequest("Unknown segment for this organization.");
    }
    const definition = parseSegmentDefinition(seg.definition);
    const contacts = await resolveSegmentContacts(organizationId, definition);
    for (const c of contacts) {
      ids.add(c.id);
    }
  }

  if (ids.size === 0) {
    return [];
  }

  const { data: eligibleRaw, error: eligibleError } = await supabase
    .from("Contact")
    .select("id")
    .in("id", [...ids])
    .eq("organizationId", organizationId)
    .is("deletedAt", null)
    .eq("status", ContactStatus.ACTIVE);
  if (eligibleError) {
    throw new Error(`Failed filtering eligible recipients: ${eligibleError.message}`);
  }
  const eligible = eligibleRaw ?? [];

  return eligible.map((c) => c.id);
}
