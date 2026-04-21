/* eslint-disable @typescript-eslint/no-explicit-any */
import { ApiError } from "@/lib/api/errors";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  type ContactWithRelations,
  findContactForOrgIncludingArchived,
} from "@/lib/contacts/contact-repository";
import { toContactDto } from "@/lib/contacts/contact-service";
import {
  segmentDefinitionSchema,
  type SegmentClause,
  type SegmentDefinitionV1,
} from "./definition-schema";

export function parseSegmentDefinition(raw: unknown): SegmentDefinitionV1 {
  return segmentDefinitionSchema.parse(raw);
}

export async function validateSegmentReferences(
  organizationId: string,
  definition: SegmentDefinitionV1,
) {
  const supabase = getSupabaseAdminClient() as any;
  for (const c of definition.clauses) {
    if (c.type === "hasTagId") {
      const { data: t } = await supabase
        .from("Tag")
        .select("id")
        .eq("id", c.tagId)
        .eq("organizationId", organizationId)
        .maybeSingle();
      if (!t) {
        throw ApiError.badRequest(`Unknown tag for this organization: ${c.tagId}`);
      }
    }
    if (c.type === "inListId") {
      const { data: l } = await supabase
        .from("List")
        .select("id")
        .eq("id", c.listId)
        .eq("organizationId", organizationId)
        .maybeSingle();
      if (!l) {
        throw ApiError.badRequest(`Unknown list for this organization: ${c.listId}`);
      }
    }
  }
}

export async function listSegments(organizationId: string) {
  const supabase = getSupabaseAdminClient() as any;
  const { data = [], error } = await supabase
    .from("Segment")
    .select("id,name,createdAt,updatedAt")
    .eq("organizationId", organizationId)
    .order("name", { ascending: true });
  if (error) {
    throw new Error(`Failed to list segments: ${error.message}`);
  }
  return data.map((r: any) => ({
    ...r,
    createdAt: new Date(r.createdAt),
    updatedAt: new Date(r.updatedAt),
  }));
}

export async function getSegment(organizationId: string, segmentId: string) {
  const supabase = getSupabaseAdminClient() as any;
  const { data, error } = await supabase
    .from("Segment")
    .select("id,organizationId,name,definition,createdAt,updatedAt")
    .eq("id", segmentId)
    .eq("organizationId", organizationId)
    .maybeSingle();
  if (error || !data) {
    return null;
  }
  return {
    ...data,
    createdAt: new Date(data.createdAt),
    updatedAt: new Date(data.updatedAt),
  };
}

export async function createSegment(
  organizationId: string,
  input: { name: string; definition: SegmentDefinitionV1 },
) {
  await validateSegmentReferences(organizationId, input.definition);
  const supabase = getSupabaseAdminClient() as any;
  const { data, error } = await supabase
    .from("Segment")
    .insert({
      organizationId,
      name: input.name,
      definition: input.definition,
    })
    .select("id,organizationId,name,definition,createdAt,updatedAt")
    .single();
  if (error || !data) {
    throw new Error(`Failed to create segment: ${error?.message ?? "unknown"}`);
  }
  return {
    ...data,
    createdAt: new Date(data.createdAt),
    updatedAt: new Date(data.updatedAt),
  };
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
  const supabase = getSupabaseAdminClient() as any;
  const { data, error } = await supabase
    .from("Segment")
    .update({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.definition !== undefined ? { definition: input.definition } : {}),
    })
    .eq("id", segmentId)
    .select("id,organizationId,name,definition,createdAt,updatedAt")
    .single();
  if (error || !data) {
    throw new Error(`Failed to update segment: ${error?.message ?? "unknown"}`);
  }
  return {
    ...data,
    createdAt: new Date(data.createdAt),
    updatedAt: new Date(data.updatedAt),
  };
}

export async function deleteSegment(organizationId: string, segmentId: string) {
  const existing = await getSegment(organizationId, segmentId);
  if (!existing) {
    throw ApiError.notFound("Segment not found");
  }
  const supabase = getSupabaseAdminClient() as any;
  const { error } = await supabase.from("Segment").delete().eq("id", segmentId);
  if (error) {
    throw new Error(`Failed to delete segment: ${error.message}`);
  }
}

async function fetchCandidateContacts(organizationId: string) {
  const supabase = getSupabaseAdminClient() as any;
  const { data = [], error } = await supabase
    .from("Contact")
    .select(
      "id,organizationId,firstName,lastName,email,phoneRaw,phoneE164,status,source,notes,deletedAt,createdAt,updatedAt",
    )
    .eq("organizationId", organizationId)
    .is("deletedAt", null);
  if (error) {
    throw new Error(`Failed to query contacts for segment: ${error.message}`);
  }
  const contacts: ContactWithRelations[] = [];
  for (const row of data as any[]) {
    const hydrated = await findContactForOrgIncludingArchived(row.id, organizationId);
    if (hydrated && hydrated.deletedAt == null) {
      contacts.push(hydrated);
    }
  }
  return contacts;
}

function matchesClause(contact: ContactWithRelations, clause: SegmentClause): boolean {
  switch (clause.type) {
    case "tagNameContains":
      return contact.tagLinks.some((t) =>
        t.tag.name.toLowerCase().includes(clause.value.toLowerCase()),
      );
    case "hasTagId":
      return contact.tagLinks.some((t) => t.tag.id === clause.tagId);
    case "inListId":
      return contact.listLinks.some((l) => l.list.id === clause.listId);
    case "contactStatus":
      return contact.status === clause.status;
    case "subscribed":
      return clause.value ? contact.status === "ACTIVE" : contact.status === "UNSUBSCRIBED";
    case "createdAt": {
      const created = contact.createdAt.getTime();
      const gte = clause.gte ? new Date(clause.gte).getTime() : null;
      const lte = clause.lte ? new Date(clause.lte).getTime() : null;
      return (gte == null || created >= gte) && (lte == null || created <= lte);
    }
    default:
      return false;
  }
}

export async function resolveSegmentContacts(
  organizationId: string,
  definition: SegmentDefinitionV1,
) {
  const candidates = await fetchCandidateContacts(organizationId);
  if (definition.clauses.length === 0) {
    return [] as ContactWithRelations[];
  }
  return candidates.filter((contact) =>
    definition.clauses.every((clause) => matchesClause(contact, clause)),
  );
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
  const matches = await resolveSegmentContacts(organizationId, definition);
  return matches.length;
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
  const matches = await resolveSegmentContacts(organizationId, definition);
  const sorted = matches.sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );
  const take = opts.take;
  const start = opts.cursor
    ? Math.max(0, sorted.findIndex((c) => c.id === opts.cursor) + 1)
    : 0;
  const rows = sorted.slice(start, start + take + 1);

  let nextCursor: string | null = null;
  let page = rows;
  if (rows.length > take) {
    nextCursor = rows[take - 1]!.id;
    page = rows.slice(0, take);
  }

  return {
    contacts: page.map((c) => toContactDto(c)),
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
