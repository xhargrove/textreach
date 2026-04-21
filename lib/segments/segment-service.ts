import { ApiError } from "@/lib/api/errors";
import { prisma } from "@/lib/prisma";
import {
  contactDetailInclude,
  type ContactWithRelations,
} from "@/lib/contacts/contact-repository";
import { toContactDto } from "@/lib/contacts/contact-service";
import {
  segmentDefinitionSchema,
  type SegmentDefinitionV1,
} from "./definition-schema";
import { definitionToContactWhere } from "./segment-evaluator";

export function parseSegmentDefinition(raw: unknown): SegmentDefinitionV1 {
  return segmentDefinitionSchema.parse(raw);
}

export async function validateSegmentReferences(
  organizationId: string,
  definition: SegmentDefinitionV1,
) {
  for (const c of definition.clauses) {
    if (c.type === "hasTagId") {
      const t = await prisma.tag.findFirst({
        where: { id: c.tagId, organizationId },
        select: { id: true },
      });
      if (!t) {
        throw ApiError.badRequest(`Unknown tag for this organization: ${c.tagId}`);
      }
    }
    if (c.type === "inListId") {
      const l = await prisma.list.findFirst({
        where: { id: c.listId, organizationId },
        select: { id: true },
      });
      if (!l) {
        throw ApiError.badRequest(`Unknown list for this organization: ${c.listId}`);
      }
    }
  }
}

export async function listSegments(organizationId: string) {
  return prisma.segment.findMany({
    where: { organizationId },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

export async function getSegment(organizationId: string, segmentId: string) {
  return prisma.segment.findFirst({
    where: { id: segmentId, organizationId },
  });
}

export async function createSegment(
  organizationId: string,
  input: { name: string; definition: SegmentDefinitionV1 },
) {
  await validateSegmentReferences(organizationId, input.definition);
  return prisma.segment.create({
    data: {
      organizationId,
      name: input.name,
      definition: input.definition as object,
    },
  });
}

export async function updateSegment(
  organizationId: string,
  segmentId: string,
  input: { name?: string; definition?: SegmentDefinitionV1 },
) {
  const existing = await getSegment(organizationId, segmentId);
  if (!existing) {
    throw ApiError.notFound("Segment not found");
  }
  if (input.definition) {
    await validateSegmentReferences(organizationId, input.definition);
  }
  return prisma.segment.update({
    where: { id: segmentId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.definition !== undefined
        ? { definition: input.definition as object }
        : {}),
    },
  });
}

export async function deleteSegment(organizationId: string, segmentId: string) {
  const existing = await getSegment(organizationId, segmentId);
  if (!existing) {
    throw ApiError.notFound("Segment not found");
  }
  await prisma.segment.delete({ where: { id: segmentId } });
}

export async function countSegmentMembers(
  organizationId: string,
  segmentId: string,
) {
  const seg = await getSegment(organizationId, segmentId);
  if (!seg) {
    throw ApiError.notFound("Segment not found");
  }
  const definition = parseSegmentDefinition(seg.definition);
  const where = definitionToContactWhere(organizationId, definition);
  return prisma.contact.count({ where });
}

export async function listSegmentMembers(
  organizationId: string,
  segmentId: string,
  opts: { take: number; cursor?: string },
) {
  const seg = await getSegment(organizationId, segmentId);
  if (!seg) {
    throw ApiError.notFound("Segment not found");
  }
  const definition = parseSegmentDefinition(seg.definition);
  const where = definitionToContactWhere(organizationId, definition);
  const take = opts.take;
  const rows = await prisma.contact.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: take + 1,
    ...(opts.cursor
      ? { skip: 1, cursor: { id: opts.cursor } }
      : {}),
    include: contactDetailInclude,
  });

  let nextCursor: string | null = null;
  let page = rows;
  if (rows.length > take) {
    nextCursor = rows[take - 1]!.id;
    page = rows.slice(0, take);
  }

  return {
    contacts: page.map((c: ContactWithRelations) => toContactDto(c)),
    nextCursor,
  };
}

export function segmentToDto(seg: {
  id: string;
  organizationId: string;
  name: string;
  definition: unknown;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: seg.id,
    organizationId: seg.organizationId,
    name: seg.name,
    definition: parseSegmentDefinition(seg.definition),
    createdAt: seg.createdAt.toISOString(),
    updatedAt: seg.updatedAt.toISOString(),
  };
}
