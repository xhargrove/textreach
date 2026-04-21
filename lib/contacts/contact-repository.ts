import { prisma } from "@/lib/prisma";
import type { ContactStatus, Prisma } from "@/app/generated/prisma/client";

export const contactDetailInclude = {
  listLinks: {
    include: { list: { select: { id: true, name: true } } },
  },
  tagLinks: {
    include: { tag: { select: { id: true, name: true } } },
  },
} satisfies Prisma.ContactInclude;

export type ContactWithRelations = Prisma.ContactGetPayload<{
  include: typeof contactDetailInclude;
}>;

export async function listContactsForOrg(
  organizationId: string,
  opts: { includeArchived: boolean; take: number; cursor?: string },
) {
  const { includeArchived, take, cursor } = opts;
  return prisma.contact.findMany({
    where: {
      organizationId,
      ...(includeArchived ? {} : { deletedAt: null }),
    },
    orderBy: { createdAt: "desc" },
    take: take + 1,
    ...(cursor
      ? {
          skip: 1,
          cursor: { id: cursor },
        }
      : {}),
    include: contactDetailInclude,
  });
}

export async function findContactForOrg(
  contactId: string,
  organizationId: string,
  opts?: { includeDeleted?: boolean },
) {
  return prisma.contact.findFirst({
    where: {
      id: contactId,
      organizationId,
      ...(opts?.includeDeleted ? {} : { deletedAt: null }),
    },
    include: contactDetailInclude,
  });
}

export async function findContactForOrgIncludingArchived(
  contactId: string,
  organizationId: string,
) {
  return prisma.contact.findFirst({
    where: { id: contactId, organizationId },
    include: contactDetailInclude,
  });
}

export async function createContactRow(
  organizationId: string,
  data: {
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
    phoneRaw?: string | null;
    phoneE164: string;
    status?: ContactStatus;
    source?: string | null;
    notes?: string | null;
  },
) {
  return prisma.contact.create({
    data: {
      organizationId,
      firstName: data.firstName ?? null,
      lastName: data.lastName ?? null,
      email: data.email ?? null,
      phoneRaw: data.phoneRaw ?? null,
      phoneE164: data.phoneE164,
      status: data.status ?? "ACTIVE",
      source: data.source ?? null,
      notes: data.notes ?? null,
    },
    include: contactDetailInclude,
  });
}

export async function updateContactRow(
  contactId: string,
  organizationId: string,
  data: Prisma.ContactUpdateInput,
) {
  const existing = await prisma.contact.findFirst({
    where: { id: contactId, organizationId },
    select: { id: true },
  });
  if (!existing) {
    return null;
  }
  return prisma.contact.update({
    where: { id: contactId },
    data,
    include: contactDetailInclude,
  });
}

export async function ensureListInOrg(listId: string, organizationId: string) {
  return prisma.list.findFirst({
    where: { id: listId, organizationId },
  });
}

export async function ensureTagInOrg(tagId: string, organizationId: string) {
  return prisma.tag.findFirst({
    where: { id: tagId, organizationId },
  });
}

export async function addContactToList(
  contactId: string,
  listId: string,
  organizationId: string,
) {
  const contact = await prisma.contact.findFirst({
    where: { id: contactId, organizationId },
  });
  if (!contact) return null;

  await prisma.contactOnList.upsert({
    where: {
      contactId_listId: { contactId, listId },
    },
    create: { contactId, listId },
    update: {},
  });

  return findContactForOrgIncludingArchived(contactId, organizationId);
}

export async function removeContactFromList(
  contactId: string,
  listId: string,
  organizationId: string,
) {
  const contact = await prisma.contact.findFirst({
    where: { id: contactId, organizationId },
  });
  if (!contact) return null;

  await prisma.contactOnList.deleteMany({
    where: { contactId, listId },
  });

  return findContactForOrgIncludingArchived(contactId, organizationId);
}

export async function addContactToTag(
  contactId: string,
  tagId: string,
  organizationId: string,
) {
  const contact = await prisma.contact.findFirst({
    where: { id: contactId, organizationId },
  });
  if (!contact) return null;

  await prisma.contactOnTag.upsert({
    where: {
      contactId_tagId: { contactId, tagId },
    },
    create: { contactId, tagId },
    update: {},
  });

  return findContactForOrgIncludingArchived(contactId, organizationId);
}

export async function removeContactFromTag(
  contactId: string,
  tagId: string,
  organizationId: string,
) {
  const contact = await prisma.contact.findFirst({
    where: { id: contactId, organizationId },
  });
  if (!contact) return null;

  await prisma.contactOnTag.deleteMany({
    where: { contactId, tagId },
  });

  return findContactForOrgIncludingArchived(contactId, organizationId);
}
