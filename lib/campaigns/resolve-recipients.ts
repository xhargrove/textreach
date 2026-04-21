import { ContactStatus } from "@/app/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api/errors";
import {
  getSegment,
  parseSegmentDefinition,
} from "@/lib/segments/segment-service";
import { definitionToContactWhere } from "@/lib/segments/segment-evaluator";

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

  for (const listId of targets.targetListIds) {
    const list = await prisma.list.findFirst({
      where: { id: listId, organizationId },
      select: { id: true },
    });
    if (!list) {
      throw ApiError.badRequest(`Unknown list for this organization: ${listId}`);
    }
    const rows = await prisma.contactOnList.findMany({
      where: { listId },
      select: { contactId: true },
    });
    for (const r of rows) {
      ids.add(r.contactId);
    }
  }

  for (const tagId of targets.targetTagIds) {
    const tag = await prisma.tag.findFirst({
      where: { id: tagId, organizationId },
      select: { id: true },
    });
    if (!tag) {
      throw ApiError.badRequest(`Unknown tag for this organization: ${tagId}`);
    }
    const rows = await prisma.contactOnTag.findMany({
      where: { tagId },
      select: { contactId: true },
    });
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
    const where = definitionToContactWhere(organizationId, definition);
    const contacts = await prisma.contact.findMany({
      where,
      select: { id: true },
    });
    for (const c of contacts) {
      ids.add(c.id);
    }
  }

  if (ids.size === 0) {
    return [];
  }

  const eligible = await prisma.contact.findMany({
    where: {
      id: { in: [...ids] },
      organizationId,
      deletedAt: null,
      status: ContactStatus.ACTIVE,
    },
    select: { id: true },
  });

  return eligible.map((c) => c.id);
}
