import type { Prisma } from "@/app/generated/prisma/client";
import { ContactStatus } from "@/app/generated/prisma/enums";
import type { SegmentClause, SegmentDefinitionV1 } from "./definition-schema";

/**
 * Builds a deterministic, tenant-scoped Contact filter. Always ANDs clauses.
 * Excludes soft-deleted contacts (deletedAt set), matching list contacts default.
 * Empty clauses → no matches (safe default).
 */
export function definitionToContactWhere(
  organizationId: string,
  definition: SegmentDefinitionV1,
): Prisma.ContactWhereInput {
  const base: Prisma.ContactWhereInput = {
    organizationId,
    deletedAt: null,
  };

  if (definition.clauses.length === 0) {
    return { AND: [base, { id: { in: [] } }] };
  }

  const parts: Prisma.ContactWhereInput[] = definition.clauses.map((c) =>
    clauseToWhere(organizationId, c),
  );

  return { AND: [base, ...parts] };
}

function clauseToWhere(
  organizationId: string,
  clause: SegmentClause,
): Prisma.ContactWhereInput {
  switch (clause.type) {
    case "tagNameContains":
      return {
        tagLinks: {
          some: {
            tag: {
              organizationId,
              name: { contains: clause.value, mode: "insensitive" },
            },
          },
        },
      };
    case "hasTagId":
      return {
        tagLinks: {
          some: {
            tagId: clause.tagId,
            tag: { organizationId },
          },
        },
      };
    case "inListId":
      return {
        listLinks: {
          some: {
            listId: clause.listId,
            list: { organizationId },
          },
        },
      };
    case "contactStatus":
      return { status: clause.status };
    case "subscribed":
      return {
        status:
          clause.value === true
            ? ContactStatus.ACTIVE
            : ContactStatus.UNSUBSCRIBED,
      };
    case "createdAt": {
      const createdAt: Prisma.DateTimeFilter = {};
      if (clause.gte) {
        createdAt.gte = new Date(clause.gte);
      }
      if (clause.lte) {
        createdAt.lte = new Date(clause.lte);
      }
      return { createdAt };
    }
    default: {
      const _exhaustive: never = clause;
      return _exhaustive;
    }
  }
}
