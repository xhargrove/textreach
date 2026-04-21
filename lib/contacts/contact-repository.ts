import { randomUUID } from "crypto";
import type { ContactStatus } from "@/lib/enums/canonical";
import { ApiError } from "@/lib/api/errors";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export type ContactWithRelations = {
  id: string;
  organizationId: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phoneRaw: string | null;
  phoneE164: string;
  status: ContactStatus;
  source: string | null;
  notes: string | null;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  listLinks: { list: { id: string; name: string } }[];
  tagLinks: { tag: { id: string; name: string } }[];
};

type ContactBaseRow = Omit<ContactWithRelations, "listLinks" | "tagLinks">;

async function hydrateContactsWithRelations(
  contacts: ContactBaseRow[],
): Promise<ContactWithRelations[]> {
  if (contacts.length === 0) {
    return [];
  }
  const supabase = getSupabaseAdminClient();
  const contactIds = contacts.map((c) => c.id);

  const { data: listRowsRaw, error: listJoinErr } = await supabase
    .from("ContactOnList")
    .select("contactId,listId")
    .in("contactId", contactIds);
  if (listJoinErr) {
    throw new Error(`Failed to load contact list links: ${listJoinErr.message}`);
  }
  const listRows = listRowsRaw ?? [];

  const { data: tagRowsRaw, error: tagJoinErr } = await supabase
    .from("ContactOnTag")
    .select("contactId,tagId")
    .in("contactId", contactIds);
  if (tagJoinErr) {
    throw new Error(`Failed to load contact tag links: ${tagJoinErr.message}`);
  }
  const tagRows = tagRowsRaw ?? [];

  const listIds = [...new Set(listRows.map((r) => r.listId).filter(Boolean))];
  const listsById = new Map<string, { id: string; name: string }>();
  if (listIds.length > 0) {
    const { data: listsRaw, error: listsErr } = await supabase
      .from("List")
      .select("id,name")
      .in("id", listIds);
    if (listsErr) {
      throw new Error(`Failed to load lists: ${listsErr.message}`);
    }
    const lists = listsRaw ?? [];
    for (const row of lists) {
      listsById.set(row.id, { id: row.id, name: row.name });
    }
  }

  const tagIds = [...new Set(tagRows.map((r) => r.tagId).filter(Boolean))];
  const tagsById = new Map<string, { id: string; name: string }>();
  if (tagIds.length > 0) {
    const { data: tagsRaw, error: tagsErr } = await supabase
      .from("Tag")
      .select("id,name")
      .in("id", tagIds);
    if (tagsErr) {
      throw new Error(`Failed to load tags: ${tagsErr.message}`);
    }
    const tags = tagsRaw ?? [];
    for (const row of tags) {
      tagsById.set(row.id, { id: row.id, name: row.name });
    }
  }

  const listLinksByContact = new Map<string, { list: { id: string; name: string } }[]>();
  for (const r of listRows) {
    const list = listsById.get(r.listId);
    if (!list) continue;
    const cur = listLinksByContact.get(r.contactId) ?? [];
    cur.push({ list });
    listLinksByContact.set(r.contactId, cur);
  }

  const tagLinksByContact = new Map<string, { tag: { id: string; name: string } }[]>();
  for (const r of tagRows) {
    const tag = tagsById.get(r.tagId);
    if (!tag) continue;
    const cur = tagLinksByContact.get(r.contactId) ?? [];
    cur.push({ tag });
    tagLinksByContact.set(r.contactId, cur);
  }

  return contacts.map((contact) => ({
    ...contact,
    listLinks: listLinksByContact.get(contact.id) ?? [],
    tagLinks: tagLinksByContact.get(contact.id) ?? [],
  }));
}

export async function listContactsForOrg(
  organizationId: string,
  opts: { includeArchived: boolean; take: number; cursor?: string },
) {
  const { includeArchived, take, cursor } = opts;
  const supabase = getSupabaseAdminClient();
  let query = supabase
    .from("Contact")
    .select(
      "id,organizationId,firstName,lastName,email,phoneRaw,phoneE164,status,source,notes,deletedAt,createdAt,updatedAt",
    )
    .eq("organizationId", organizationId)
    .order("createdAt", { ascending: false })
    .limit(take + 1);
  if (!includeArchived) {
    query = query.is("deletedAt", null);
  }
  if (cursor) {
    const { data: cursorRow } = await supabase
      .from("Contact")
      .select("createdAt")
      .eq("id", cursor)
      .maybeSingle();
    if (cursorRow?.createdAt) {
      query = query.lt("createdAt", cursorRow.createdAt);
    }
  }
  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to list contacts: ${error.message}`);
  }
  const dataRows = data ?? [];
  const rows: ContactBaseRow[] = dataRows.map((row) => ({
    ...row,
    deletedAt: row.deletedAt ? new Date(row.deletedAt) : null,
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
  }));
  return hydrateContactsWithRelations(rows);
}

export async function findContactForOrg(
  contactId: string,
  organizationId: string,
  opts?: { includeDeleted?: boolean },
) {
  const supabase = getSupabaseAdminClient();
  let query = supabase
    .from("Contact")
    .select(
      "id,organizationId,firstName,lastName,email,phoneRaw,phoneE164,status,source,notes,deletedAt,createdAt,updatedAt",
    )
    .eq("id", contactId)
    .eq("organizationId", organizationId);
  if (!opts?.includeDeleted) {
    query = query.is("deletedAt", null);
  }
  const { data: row, error } = await query.maybeSingle();
  if (error || !row) {
    return null;
  }
  const hydrated = await hydrateContactsWithRelations([
    {
      ...row,
      deletedAt: row.deletedAt ? new Date(row.deletedAt) : null,
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt),
    },
  ]);
  return hydrated[0] ?? null;
}

export async function findContactForOrgIncludingArchived(
  contactId: string,
  organizationId: string,
) {
  return findContactForOrg(contactId, organizationId, { includeDeleted: true });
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
  const supabase = getSupabaseAdminClient();
  const nowIso = new Date().toISOString();
  const { data: created, error } = await supabase
    .from("Contact")
    .insert({
      id: randomUUID(),
      organizationId,
      firstName: data.firstName ?? null,
      lastName: data.lastName ?? null,
      email: data.email ?? null,
      phoneRaw: data.phoneRaw ?? null,
      phoneE164: data.phoneE164,
      status: data.status ?? "ACTIVE",
      source: data.source ?? null,
      notes: data.notes ?? null,
      createdAt: nowIso,
      updatedAt: nowIso,
    })
    .select(
      "id,organizationId,firstName,lastName,email,phoneRaw,phoneE164,status,source,notes,deletedAt,createdAt,updatedAt",
    )
    .single();
  if (error || !created) {
    const code = (error as { code?: string } | null)?.code;
    const msg = error?.message ?? "unknown";
    if (code === "23505" || msg.includes("duplicate key")) {
      throw ApiError.conflict(
        "A contact with this phone number already exists for this organization.",
      );
    }
    throw new Error(`Failed to create contact: ${msg}${code ? ` (${code})` : ""}`);
  }
  return {
    id: created.id,
    organizationId: created.organizationId,
    firstName: created.firstName,
    lastName: created.lastName,
    email: created.email,
    phoneRaw: created.phoneRaw,
    phoneE164: created.phoneE164,
    status: created.status,
    source: created.source,
    notes: created.notes,
    deletedAt: created.deletedAt ? new Date(created.deletedAt) : null,
    createdAt: new Date(created.createdAt),
    updatedAt: new Date(created.updatedAt),
    listLinks: [],
    tagLinks: [],
  };
}

export async function updateContactRow(
  contactId: string,
  organizationId: string,
  data: Record<string, unknown>,
) {
  const supabase = getSupabaseAdminClient();
  const { data: existing } = await supabase
    .from("Contact")
    .select("id")
    .eq("id", contactId)
    .eq("organizationId", organizationId)
    .maybeSingle();
  if (!existing) {
    return null;
  }
  const normalizedData = {
    ...data,
    ...(data.deletedAt instanceof Date
      ? { deletedAt: data.deletedAt.toISOString() }
      : {}),
  };
  const { error } = await supabase
    .from("Contact")
    .update(normalizedData)
    .eq("id", contactId)
    .eq("organizationId", organizationId);
  if (error) {
    throw new Error(`Failed to update contact: ${error.message}`);
  }
  return findContactForOrgIncludingArchived(contactId, organizationId);
}

export async function ensureListInOrg(listId: string, organizationId: string) {
  const supabase = getSupabaseAdminClient();
  const { data } = await supabase
    .from("List")
    .select("id,name")
    .eq("id", listId)
    .eq("organizationId", organizationId)
    .maybeSingle();
  return data ?? null;
}

export async function ensureTagInOrg(tagId: string, organizationId: string) {
  const supabase = getSupabaseAdminClient();
  const { data } = await supabase
    .from("Tag")
    .select("id,name")
    .eq("id", tagId)
    .eq("organizationId", organizationId)
    .maybeSingle();
  return data ?? null;
}

export async function addContactToList(
  contactId: string,
  listId: string,
  organizationId: string,
) {
  const supabase = getSupabaseAdminClient();
  const { data: contact } = await supabase
    .from("Contact")
    .select("id")
    .eq("id", contactId)
    .eq("organizationId", organizationId)
    .maybeSingle();
  if (!contact) return null;

  await supabase
    .from("ContactOnList")
    .upsert({ contactId, listId }, { onConflict: "contactId,listId" });

  return findContactForOrgIncludingArchived(contactId, organizationId);
}

export async function removeContactFromList(
  contactId: string,
  listId: string,
  organizationId: string,
) {
  const supabase = getSupabaseAdminClient();
  const { data: contact } = await supabase
    .from("Contact")
    .select("id")
    .eq("id", contactId)
    .eq("organizationId", organizationId)
    .maybeSingle();
  if (!contact) return null;

  await supabase
    .from("ContactOnList")
    .delete()
    .eq("contactId", contactId)
    .eq("listId", listId);

  return findContactForOrgIncludingArchived(contactId, organizationId);
}

export async function addContactToTag(
  contactId: string,
  tagId: string,
  organizationId: string,
) {
  const supabase = getSupabaseAdminClient();
  const { data: contact } = await supabase
    .from("Contact")
    .select("id")
    .eq("id", contactId)
    .eq("organizationId", organizationId)
    .maybeSingle();
  if (!contact) return null;

  await supabase
    .from("ContactOnTag")
    .upsert({ contactId, tagId }, { onConflict: "contactId,tagId" });

  return findContactForOrgIncludingArchived(contactId, organizationId);
}

export async function removeContactFromTag(
  contactId: string,
  tagId: string,
  organizationId: string,
) {
  const supabase = getSupabaseAdminClient();
  const { data: contact } = await supabase
    .from("Contact")
    .select("id")
    .eq("id", contactId)
    .eq("organizationId", organizationId)
    .maybeSingle();
  if (!contact) return null;

  await supabase
    .from("ContactOnTag")
    .delete()
    .eq("contactId", contactId)
    .eq("tagId", tagId);

  return findContactForOrgIncludingArchived(contactId, organizationId);
}
