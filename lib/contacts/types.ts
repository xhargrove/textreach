/** JSON shapes returned by the contacts API (`toContactDto` + list responses). */

export type ContactListTagRef = {
  id: string;
  name: string;
};

export type ContactDto = {
  id: string;
  organizationId: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phoneRaw: string | null;
  phoneE164: string;
  status: "ACTIVE" | "UNSUBSCRIBED";
  source: string | null;
  notes: string | null;
  archived: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  lists: ContactListTagRef[];
  tags: ContactListTagRef[];
};

export type ListSummary = { id: string; name: string };
export type TagSummary = { id: string; name: string };
