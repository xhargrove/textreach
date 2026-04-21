import { parse } from "csv-parse/sync";
import { ApiError } from "@/lib/api/errors";
import type { ContactStatus } from "@/app/generated/prisma/enums";
import { getMappedCell } from "./csv-column-map";
import type { CsvContactMapping } from "./import-schemas";
import { normalizeToE164 } from "./phone";

export const CSV_IMPORT_MAX_BYTES = 5 * 1024 * 1024;
export const CSV_IMPORT_MAX_ROWS = 50_000;
export const CSV_IMPORT_PREVIEW_ROWS = 40;
export const CSV_IMPORT_CREATE_CHUNK = 500;

function parseStatus(s: string): ContactStatus | "INVALID" {
  const u = s.trim().toUpperCase();
  if (!u) return "ACTIVE";
  if (u === "ACTIVE" || u === "UNSUBSCRIBED") return u;
  return "INVALID";
}

export type NormalizedImportRow = {
  rowIndex: number;
  phoneRaw: string;
  phoneE164: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  source: string | null;
  notes: string | null;
  status: ContactStatus;
};

export function parseCsvPayload(csvText: string) {
  if (Buffer.byteLength(csvText, "utf8") > CSV_IMPORT_MAX_BYTES) {
    throw ApiError.badRequest("CSV exceeds maximum upload size");
  }
  let rows: Record<string, string>[];
  try {
    rows = parse(csvText, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      bom: true,
      relax_column_count: true,
      relax_quotes: true,
    }) as Record<string, string>[];
  } catch {
    throw ApiError.badRequest("Could not parse CSV");
  }
  if (rows.length > CSV_IMPORT_MAX_ROWS) {
    throw ApiError.badRequest(
      `Too many rows (maximum ${CSV_IMPORT_MAX_ROWS})`,
    );
  }
  const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
  return { headers, rows };
}

function mappedPreviewRow(
  row: Record<string, string>,
  mapping: CsvContactMapping,
  normalized?: NormalizedImportRow,
): Record<string, string> {
  return {
    phone: getMappedCell(row, mapping.phone),
    phoneE164: normalized?.phoneE164 ?? "",
    firstName: getMappedCell(row, mapping.firstName ?? undefined),
    lastName: getMappedCell(row, mapping.lastName ?? undefined),
    email: getMappedCell(row, mapping.email ?? undefined),
    source: getMappedCell(row, mapping.source ?? undefined),
    notes: getMappedCell(row, mapping.notes ?? undefined),
    status: getMappedCell(row, mapping.status ?? undefined),
  };
}

export function validateMappedRow(
  row: Record<string, string>,
  rowIndex: number,
  mapping: CsvContactMapping,
): { issues: string[]; normalized?: NormalizedImportRow } {
  const issues: string[] = [];
  const phoneRaw = getMappedCell(row, mapping.phone).trim();
  if (!phoneRaw) {
    issues.push("Phone is empty");
  }
  const phoneE164 = phoneRaw ? normalizeToE164(phoneRaw) : null;
  if (phoneRaw && !phoneE164) {
    issues.push("Phone could not be normalized to E.164");
  }

  const emailCell = getMappedCell(row, mapping.email ?? undefined).trim();
  let email: string | null = null;
  if (emailCell) {
    const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailCell);
    if (!ok) issues.push("Email format invalid");
    else email = emailCell;
  }

  const statusCell = getMappedCell(row, mapping.status ?? undefined);
  const st = parseStatus(statusCell);
  if (
    mapping.status &&
    getMappedCell(row, mapping.status).trim() &&
    st === "INVALID"
  ) {
    issues.push("Status must be ACTIVE or UNSUBSCRIBED");
  }

  const firstName =
    getMappedCell(row, mapping.firstName ?? undefined).trim() || null;
  const lastName =
    getMappedCell(row, mapping.lastName ?? undefined).trim() || null;
  const source =
    getMappedCell(row, mapping.source ?? undefined).trim() || null;
  const notes =
    getMappedCell(row, mapping.notes ?? undefined).trim() || null;

  if (issues.length > 0 || !phoneE164) {
    return { issues };
  }

  return {
    issues: [],
    normalized: {
      rowIndex,
      phoneRaw: phoneRaw || phoneE164,
      phoneE164,
      firstName,
      lastName,
      email,
      source,
      notes,
      status: st === "INVALID" ? "ACTIVE" : st,
    },
  };
}

export type ScanResult = {
  preview: Array<{
    rowIndex: number;
    issues: string[];
    mappedPreview: Record<string, string>;
  }>;
  stats: {
    totalDataRows: number;
    validRowsAfterFileDedupe: number;
    invalidRows: number;
    duplicateRowsInFile: number;
  };
  normalizedUnique: NormalizedImportRow[];
};

export function scanCsvRows(
  rows: Record<string, string>[],
  mapping: CsvContactMapping,
): ScanResult {
  const seenPhone = new Set<string>();
  const normalizedUnique: NormalizedImportRow[] = [];
  let invalidRows = 0;
  let duplicateRowsInFile = 0;
  const preview: ScanResult["preview"] = [];

  rows.forEach((row, i) => {
    const rowIndex = i + 2;
    const v = validateMappedRow(row, rowIndex, mapping);
    const includePreview = i < CSV_IMPORT_PREVIEW_ROWS;

    if (v.issues.length > 0) {
      invalidRows++;
      if (includePreview) {
        preview.push({
          rowIndex,
          issues: v.issues,
          mappedPreview: mappedPreviewRow(row, mapping),
        });
      }
      return;
    }

    const n = v.normalized!;
    if (seenPhone.has(n.phoneE164)) {
      duplicateRowsInFile++;
      invalidRows++;
      if (includePreview) {
        preview.push({
          rowIndex,
          issues: ["Duplicate phone in file (first occurrence kept)"],
          mappedPreview: mappedPreviewRow(row, mapping, n),
        });
      }
      return;
    }

    seenPhone.add(n.phoneE164);
    normalizedUnique.push(n);
    if (includePreview) {
      preview.push({
        rowIndex,
        issues: [],
        mappedPreview: mappedPreviewRow(row, mapping, n),
      });
    }
  });

  return {
    preview,
    stats: {
      totalDataRows: rows.length,
      validRowsAfterFileDedupe: normalizedUnique.length,
      invalidRows,
      duplicateRowsInFile,
    },
    normalizedUnique,
  };
}
