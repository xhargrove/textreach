import { ApiError } from "@/lib/api/errors";
import type { Prisma } from "@/app/generated/prisma/client";
import { ContactStatus } from "@/app/generated/prisma/enums";
import { normalizeToE164 } from "./phone";
import type { z } from "zod";
import {
  addContactToList,
  addContactToTag,
  createContactRow,
  findContactForOrg,
  findContactForOrgIncludingArchived,
  listContactsForOrg,
  removeContactFromList,
  removeContactFromTag,
  ensureListInOrg,
  ensureTagInOrg,
  updateContactRow,
  type ContactWithRelations,
} from "./contact-repository";
import type {
  createContactBodySchema,
  updateContactBodySchema,
} from "./schemas";

function resolvePhoneE164(
  phone: string | undefined,
  phoneE164: string | undefined,
): string {
  if (phoneE164?.trim()) {
    const direct = normalizeToE164(phoneE164.trim());
    if (direct) return direct;
    throw ApiError.badRequest("Invalid phoneE164");
  }
  if (phone?.trim()) {
    const n = normalizeToE164(phone.trim());
    if (n) return n;
    throw ApiError.badRequest("Could not normalize phone to E.164");
  }
  throw ApiError.badRequest("Phone required");
}

export function toContactDto(c: ContactWithRelations) {
  return {
    id: c.id,
    organizationId: c.organizationId,
    firstName: c.firstName,
    lastName: c.lastName,
    email: c.email,
    phoneRaw: c.phoneRaw,
    phoneE164: c.phoneE164,
    status: c.status,
    source: c.source,
    notes: c.notes,
    archived: c.deletedAt != null,
    deletedAt: c.deletedAt?.toISOString() ?? null,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
    lists: c.listLinks.map((l) => ({ id: l.list.id, name: l.list.name })),
    tags: c.tagLinks.map((t) => ({ id: t.tag.id, name: t.tag.name })),
  };
}

export type CreateContactBody = z.infer<typeof createContactBodySchema>;
export type UpdateContactBody = z.infer<typeof updateContactBodySchema>;

export async function createContact(
  organizationId: string,
  body: CreateContactBody,
) {
  const phoneE164 = resolvePhoneE164(body.phone, body.phoneE164);
  const phoneRaw = body.phoneRaw ?? body.phone ?? null;

  const row = await createContactRow(organizationId, {
    firstName: body.firstName,
    lastName: body.lastName,
    email: body.email,
    phoneRaw,
    phoneE164,
    status: body.status as ContactStatus | undefined,
    source: body.source,
    notes: body.notes,
  });

  return toContactDto(row);
}

export async function updateContact(
  organizationId: string,
  contactId: string,
  body: UpdateContactBody,
) {
  const data: Prisma.ContactUpdateInput = {};

  if (body.firstName !== undefined) data.firstName = body.firstName;
  if (body.lastName !== undefined) data.lastName = body.lastName;
  if (body.email !== undefined) data.email = body.email;
  if (body.source !== undefined) data.source = body.source;
  if (body.notes !== undefined) data.notes = body.notes;
  if (body.status !== undefined) data.status = body.status;

  if (body.phone !== undefined || body.phoneE164 !== undefined) {
    const e164 = resolvePhoneE164(body.phone, body.phoneE164);
    data.phoneE164 = e164;
    if (body.phoneRaw !== undefined) {
      data.phoneRaw = body.phoneRaw;
    } else if (body.phone !== undefined) {
      data.phoneRaw = body.phone;
    }
  } else if (body.phoneRaw !== undefined) {
    data.phoneRaw = body.phoneRaw;
  }

  if (body.archived === true) {
    data.deletedAt = new Date();
  } else if (body.archived === false) {
    data.deletedAt = null;
  }

  if (Object.keys(data).length === 0) {
    const existing = await findContactForOrgIncludingArchived(
      contactId,
      organizationId,
    );
    if (!existing) {
      throw ApiError.notFound("Contact not found");
    }
    return toContactDto(existing);
  }

  const row = await updateContactRow(contactId, organizationId, data);
  if (!row) {
    throw ApiError.notFound("Contact not found");
  }
  return toContactDto(row);
}

export async function listContacts(
  organizationId: string,
  query: { includeArchived: boolean; limit: number; cursor?: string },
) {
  const take = Math.min(Math.max(query.limit, 1), 100);
  const rows = await listContactsForOrg(organizationId, {
    includeArchived: query.includeArchived,
    take,
    cursor: query.cursor,
  });

  let nextCursor: string | null = null;
  let page = rows;
  if (rows.length > take) {
    nextCursor = rows[take - 1]!.id;
    page = rows.slice(0, take);
  }

  return {
    contacts: page.map(toContactDto),
    nextCursor,
  };
}

export async function getContact(
  organizationId: string,
  contactId: string,
  includeArchived: boolean,
) {
  const row = includeArchived
    ? await findContactForOrgIncludingArchived(contactId, organizationId)
    : await findContactForOrg(contactId, organizationId);

  if (!row) {
    throw ApiError.notFound("Contact not found");
  }
  return toContactDto(row);
}

export async function assignContactList(
  organizationId: string,
  contactId: string,
  listId: string,
) {
  const list = await ensureListInOrg(listId, organizationId);
  if (!list) {
    throw ApiError.notFound("List not found");
  }

  const row = await addContactToList(contactId, listId, organizationId);
  if (!row) {
    throw ApiError.notFound("Contact not found");
  }
  return toContactDto(row);
}

export async function removeContactList(
  organizationId: string,
  contactId: string,
  listId: string,
) {
  const row = await removeContactFromList(contactId, listId, organizationId);
  if (!row) {
    throw ApiError.notFound("Contact not found");
  }
  return toContactDto(row);
}

export async function assignContactTag(
  organizationId: string,
  contactId: string,
  tagId: string,
) {
  const tag = await ensureTagInOrg(tagId, organizationId);
  if (!tag) {
    throw ApiError.notFound("Tag not found");
  }

  const row = await addContactToTag(contactId, tagId, organizationId);
  if (!row) {
    throw ApiError.notFound("Contact not found");
  }
  return toContactDto(row);
}

export async function removeContactTag(
  organizationId: string,
  contactId: string,
  tagId: string,
) {
  const row = await removeContactFromTag(contactId, tagId, organizationId);
  if (!row) {
    throw ApiError.notFound("Contact not found");
  }
  return toContactDto(row);
}
