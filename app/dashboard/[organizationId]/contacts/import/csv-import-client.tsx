"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import {
  alertErrorClass,
  alertSuccessClass,
  btnPrimaryClass,
  btnSecondaryClass,
  inputClass,
  labelClass,
  panelClass,
  tableWrapClass,
  tdClass,
  thClass,
} from "@/app/dashboard/ui";
import type { CsvContactMapping } from "@/lib/contacts/import-schemas";

const MAPPING_FIELDS: Array<{
  key: keyof CsvContactMapping;
  label: string;
  required?: boolean;
}> = [
  { key: "phone", label: "Phone", required: true },
  { key: "firstName", label: "First name" },
  { key: "lastName", label: "Last name" },
  { key: "email", label: "Email" },
  { key: "source", label: "Source" },
  { key: "notes", label: "Notes" },
  { key: "status", label: "Status (ACTIVE / UNSUBSCRIBED)" },
];

type PreviewRow = {
  rowIndex: number;
  issues: string[];
  mappedPreview: Record<string, string>;
};

type PreviewData = {
  headers: string[];
  mapping: CsvContactMapping;
  preview: PreviewRow[];
  stats: {
    totalDataRows: number;
    validRowsAfterFileDedupe: number;
    invalidRows: number;
    duplicateRowsInFile: number;
    rowsAlreadyInOrg: number;
    estimatedNewInserts: number;
  };
};

type ExecuteData = {
  inserted: number;
  skippedExisting: number;
  skippedInvalid: number;
  skippedDuplicateInFile: number;
  totalDataRows: number;
};

type Props = { organizationId: string };

function coerceMapping(m: CsvContactMapping): CsvContactMapping {
  return {
    phone: m.phone,
    firstName: m.firstName?.trim() || null,
    lastName: m.lastName?.trim() || null,
    email: m.email?.trim() || null,
    source: m.source?.trim() || null,
    notes: m.notes?.trim() || null,
    status: m.status?.trim() || null,
  };
}

async function parseApiResponse(res: Response): Promise<{
  ok: true;
  data: unknown;
} | { ok: false; error: { code: string; message: string } }> {
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return {
      ok: false,
      error: { code: "PARSE_ERROR", message: "Invalid JSON" },
    };
  }
  if (!res.ok) {
    const b = body as { error?: { code: string; message: string } };
    return {
      ok: false,
      error: b.error ?? { code: "HTTP_ERROR", message: res.statusText },
    };
  }
  return { ok: true, data: (body as { data: unknown }).data };
}

export function CsvImportClient({ organizationId }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<CsvContactMapping | null>(null);
  const [preview, setPreview] = useState<PreviewRow[]>([]);
  const [stats, setStats] = useState<PreviewData["stats"] | null>(null);
  const [executeResult, setExecuteResult] = useState<ExecuteData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const base = `/api/organizations/${organizationId}/contacts/import`;

  const updateMapping = useCallback(
    (key: keyof CsvContactMapping, column: string) => {
      setMapping((prev) => {
        if (!prev) return prev;
        const next = { ...prev };
        if (!column) {
          if (key === "phone") {
            return next;
          }
          (next as Record<string, unknown>)[key] = null;
        } else {
          (next as Record<string, unknown>)[key] = column;
        }
        return next as CsvContactMapping;
      });
    },
    [],
  );

  async function runPreview(overrideMapping?: CsvContactMapping | null) {
    setError(null);
    setExecuteResult(null);
    if (!file) {
      setError("Choose a CSV file first.");
      return;
    }
    const m = overrideMapping ?? mapping;
    setLoading(true);
    const fd = new FormData();
    fd.append("file", file);
    if (m) {
      fd.append("mapping", JSON.stringify(coerceMapping(m)));
    }
    const res = await fetch(`${base}/preview`, { method: "POST", body: fd });
    const out = await parseApiResponse(res);
    setLoading(false);
    if (!out.ok) {
      setError(`${out.error.code}: ${out.error.message}`);
      return;
    }
    const data = out.data as PreviewData;
    setCsvHeaders(data.headers);
    setMapping(data.mapping);
    setPreview(data.preview);
    setStats(data.stats);
  }

  async function runExecute() {
    setError(null);
    setExecuteResult(null);
    if (!file || !mapping?.phone) {
      setError("Run preview first and ensure phone column is mapped.");
      return;
    }
    setLoading(true);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("mapping", JSON.stringify(coerceMapping(mapping)));
    const res = await fetch(`${base}/execute`, { method: "POST", body: fd });
    const out = await parseApiResponse(res);
    setLoading(false);
    if (!out.ok) {
      setError(`${out.error.code}: ${out.error.message}`);
      return;
    }
    setExecuteResult(out.data as ExecuteData);
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
          Import contacts (CSV)
        </h1>
        <Link
          href={`/dashboard/${organizationId}/contacts`}
          className={btnSecondaryClass}
        >
          Back to contacts
        </Link>
      </div>

      {error ? (
        <div className={alertErrorClass} role="alert">
          {error}
        </div>
      ) : null}

      {executeResult ? (
        <div className={alertSuccessClass} role="status">
          Import finished: {executeResult.inserted} inserted,{" "}
          {executeResult.skippedExisting} skipped (already in org),{" "}
          {executeResult.skippedInvalid} invalid rows,{" "}
          {executeResult.skippedDuplicateInFile} duplicate rows in file (from{" "}
          {executeResult.totalDataRows} total rows).
        </div>
      ) : null}

      <section className={panelClass}>
        <h2 className="mb-4 text-lg font-medium text-zinc-900 dark:text-zinc-50">
          1. Upload
        </h2>
        <input
          type="file"
          accept=".csv,text/csv,text/plain"
          className={inputClass}
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setCsvHeaders([]);
            setPreview([]);
            setStats(null);
            setMapping(null);
            setExecuteResult(null);
          }}
        />
        <p className="mt-2 text-xs text-zinc-500">
          Max ~5MB. Phone numbers use{" "}
          <code className="font-mono">normalizeToE164</code> (same as API
          contacts).
        </p>
        <div className="mt-4">
          <button
            type="button"
            className={btnPrimaryClass}
            disabled={loading || !file}
            onClick={() => void runPreview(null)}
          >
            {loading ? "Working…" : "Parse & preview"}
          </button>
        </div>
      </section>

      {mapping ? (
        <section className={panelClass}>
          <h2 className="mb-4 text-lg font-medium text-zinc-900 dark:text-zinc-50">
            2. Column mapping
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {MAPPING_FIELDS.map(({ key, label, required }) => (
              <div key={key}>
                <label className={labelClass} htmlFor={`map-${key}`}>
                  {label}
                  {required ? " *" : ""}
                </label>
                <select
                  id={`map-${key}`}
                  className={inputClass}
                  value={(mapping[key] as string | null) ?? ""}
                  onChange={(e) => updateMapping(key, e.target.value)}
                >
                  {!required ? (
                    <option value="">— Not mapped —</option>
                  ) : null}
                  {csvHeaders.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-zinc-500">
            Adjust columns and refresh preview. Phone must map to the column
            containing subscriber numbers.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              className={btnSecondaryClass}
              disabled={loading || !file}
              onClick={() => void runPreview(mapping)}
            >
              {loading ? "Working…" : "Refresh preview"}
            </button>
          </div>
        </section>
      ) : null}

      {stats ? (
        <section className={panelClass}>
          <h2 className="mb-4 text-lg font-medium text-zinc-900 dark:text-zinc-50">
            3. Validation summary
          </h2>
          <ul className="space-y-1 text-sm text-zinc-700 dark:text-zinc-300">
            <li>Total data rows: {stats.totalDataRows}</li>
            <li>Valid unique (file): {stats.validRowsAfterFileDedupe}</li>
            <li>Invalid / skipped rows: {stats.invalidRows}</li>
            <li>Duplicate phones in file: {stats.duplicateRowsInFile}</li>
            <li>Already in organization (by phone): {stats.rowsAlreadyInOrg}</li>
            <li>Estimated new inserts: {stats.estimatedNewInserts}</li>
          </ul>
          <p className="mt-4 text-xs text-zinc-500">
            Existing contacts are never updated; database duplicates are skipped
            (no overwrite).
          </p>
        </section>
      ) : null}

      {preview.length > 0 ? (
        <section className={panelClass}>
          <h2 className="mb-4 text-lg font-medium text-zinc-900 dark:text-zinc-50">
            Preview (first rows)
          </h2>
          <div className={tableWrapClass}>
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <thead>
                <tr>
                  <th className={thClass}>Row</th>
                  <th className={thClass}>Issues</th>
                  <th className={thClass}>Phone → E.164</th>
                  <th className={thClass}>Name / email</th>
                </tr>
              </thead>
              <tbody>
                {preview.map((p) => (
                  <tr key={p.rowIndex}>
                    <td className={tdClass}>{p.rowIndex}</td>
                    <td className={tdClass}>
                      {p.issues.length ? (
                        <span className="text-red-700 dark:text-red-300">
                          {p.issues.join("; ")}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className={`${tdClass} font-mono text-xs`}>
                      {p.mappedPreview.phone}
                      {p.mappedPreview.phoneE164
                        ? ` → ${p.mappedPreview.phoneE164}`
                        : ""}
                    </td>
                    <td className={tdClass}>
                      {p.mappedPreview.firstName} {p.mappedPreview.lastName}{" "}
                      {p.mappedPreview.email
                        ? `· ${p.mappedPreview.email}`
                        : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {stats && mapping ? (
        <section className={panelClass}>
          <h2 className="mb-4 text-lg font-medium text-zinc-900 dark:text-zinc-50">
            4. Execute import
          </h2>
          <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-400">
            Uses the same CSV file and mapping. If you pick a new file, run
            preview again first.
          </p>
          <button
            type="button"
            className={btnPrimaryClass}
            disabled={loading || !file}
            onClick={() => void runExecute()}
          >
            {loading ? "Importing…" : "Run import"}
          </button>
        </section>
      ) : null}
    </div>
  );
}
