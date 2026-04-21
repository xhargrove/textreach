/* eslint-disable @typescript-eslint/no-explicit-any */
import { ApiError } from "@/lib/api/errors";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { suggestCsvMapping } from "./csv-column-map";
import {
  CSV_IMPORT_CREATE_CHUNK,
  parseCsvPayload,
  scanCsvRows,
} from "./csv-import-core";
import { csvMappingSchema, type CsvContactMapping } from "./import-schemas";

async function countExistingPhonesInOrg(
  organizationId: string,
  phones: string[],
): Promise<number> {
  if (phones.length === 0) return 0;
  const uniq = [...new Set(phones)];
  const chunkSize = 2000;
  let total = 0;
  const supabase = getSupabaseAdminClient() as any;
  for (let i = 0; i < uniq.length; i += chunkSize) {
    const slice = uniq.slice(i, i + chunkSize);
    const { count, error } = await supabase
      .from("Contact")
      .select("id", { count: "exact", head: true })
      .eq("organizationId", organizationId)
      .in("phoneE164", slice);
    if (error) {
      throw new Error(`Failed counting existing phones: ${error.message}`);
    }
    total += count ?? 0;
  }
  return total;
}

function resolveMapping(
  headers: string[],
  mappingJson: unknown | undefined,
): CsvContactMapping {
  if (mappingJson !== undefined && mappingJson !== null) {
    return csvMappingSchema.parse(mappingJson);
  }
  const suggested = suggestCsvMapping(headers);
  if (!suggested) {
    throw ApiError.badRequest(
      "Could not infer a phone column. Map the phone field to a CSV column explicitly.",
    );
  }
  return suggested;
}

export async function previewContactCsvImport(input: {
  organizationId: string;
  csvText: string;
  mappingJson?: unknown;
}) {
  const { headers, rows } = parseCsvPayload(input.csvText);
  const mapping = resolveMapping(headers, input.mappingJson);
  const scan = scanCsvRows(rows, mapping);
  const existing = await countExistingPhonesInOrg(
    input.organizationId,
    scan.normalizedUnique.map((r) => r.phoneE164),
  );

  return {
    headers,
    mapping,
    preview: scan.preview,
    stats: {
      ...scan.stats,
      rowsAlreadyInOrg: existing,
      estimatedNewInserts: Math.max(
        0,
        scan.normalizedUnique.length - existing,
      ),
    },
  };
}

/**
 * Inserts validated rows for the org. DB-level duplicates (same org + phoneE164)
 * are skipped via createMany skipDuplicates — existing contacts are never updated.
 */
export async function executeContactCsvImport(input: {
  organizationId: string;
  csvText: string;
  mappingJson: unknown;
}) {
  const mapping = csvMappingSchema.parse(input.mappingJson);
  const { rows } = parseCsvPayload(input.csvText);
  const scan = scanCsvRows(rows, mapping);

  let inserted = 0;
  const supabase = getSupabaseAdminClient() as any;
  for (
    let i = 0;
    i < scan.normalizedUnique.length;
    i += CSV_IMPORT_CREATE_CHUNK
  ) {
    const batch = scan.normalizedUnique.slice(i, i + CSV_IMPORT_CREATE_CHUNK);
    const { data, error } = await supabase
      .from("Contact")
      .upsert(
        batch.map((n) => ({
        organizationId: input.organizationId,
        firstName: n.firstName,
        lastName: n.lastName,
        email: n.email,
        phoneRaw: n.phoneRaw,
        phoneE164: n.phoneE164,
        status: n.status,
        source: n.source,
        notes: n.notes,
      })),
        { onConflict: "organizationId,phoneE164", ignoreDuplicates: true },
      )
      .select("id");
    if (error) {
      throw new Error(`Failed importing contacts: ${error.message}`);
    }
    inserted += (data ?? []).length;
  }

  const skippedExisting = scan.normalizedUnique.length - inserted;

  return {
    inserted,
    skippedExisting,
    skippedInvalid: scan.stats.invalidRows,
    skippedDuplicateInFile: scan.stats.duplicateRowsInFile,
    totalDataRows: scan.stats.totalDataRows,
  };
}
