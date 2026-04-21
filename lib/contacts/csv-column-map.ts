import type { CsvContactMapping } from "./import-schemas";

const FIELD_ALIASES: Record<keyof CsvContactMapping, string[]> = {
  phone: [
    "phone",
    "mobile",
    "cell",
    "telephone",
    "tel",
    "phone number",
    "phonenumber",
    "e164",
    "msisdn",
  ],
  firstName: ["first name", "firstname", "given name", "givenname", "fname"],
  lastName: ["last name", "lastname", "surname", "family name", "lname"],
  email: ["email", "e-mail", "email address"],
  source: ["source", "origin", "lead source"],
  notes: ["notes", "note", "comments", "comment"],
  status: ["status", "subscription", "opt in status"],
};

function norm(s: string) {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

function pickColumn(
  headers: string[],
  aliases: string[],
): string | null {
  const byNorm = new Map(headers.map((h) => [norm(h), h]));
  for (const alias of aliases) {
    const hit = byNorm.get(norm(alias));
    if (hit) return hit;
  }
  for (const h of headers) {
    const hn = norm(h);
    for (const alias of aliases) {
      const an = norm(alias);
      if (hn.includes(an) || an.includes(hn)) {
        return h;
      }
    }
  }
  return null;
}

/**
 * Best-effort header → field mapping when the client did not send an explicit mapping.
 */
export function suggestCsvMapping(headers: string[]): CsvContactMapping | null {
  if (headers.length === 0) return null;
  const phone = pickColumn(headers, FIELD_ALIASES.phone);
  if (!phone) return null;

  return {
    phone,
    firstName: pickColumn(headers, FIELD_ALIASES.firstName),
    lastName: pickColumn(headers, FIELD_ALIASES.lastName),
    email: pickColumn(headers, FIELD_ALIASES.email),
    source: pickColumn(headers, FIELD_ALIASES.source),
    notes: pickColumn(headers, FIELD_ALIASES.notes),
    status: pickColumn(headers, FIELD_ALIASES.status),
  };
}

export function getMappedCell(
  row: Record<string, string>,
  column: string | null | undefined,
): string {
  if (!column) return "";
  const v = row[column];
  return v == null ? "" : String(v);
}
