"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { zPaginatedContacts } from "@/lib/api/org-api-schemas";
import { orgApiJson } from "@/lib/api/org-client";
import type { ContactDto } from "@/lib/contacts/types";
import {
  alertErrorClass,
  btnPrimaryClass,
  btnSecondaryClass,
  panelClass,
  tableWrapClass,
  tdClass,
  thClass,
} from "@/app/dashboard/ui";

export type ContactsListInitial =
  | {
      ok: true;
      contacts: ContactDto[];
      nextCursor: string | null;
    }
  | { ok: false; error: string };

type Props = {
  organizationId: string;
  initial: ContactsListInitial;
};

export function ContactsListClient({ organizationId, initial }: Props) {
  const [contacts, setContacts] = useState<ContactDto[]>(
    initial.ok ? initial.contacts : [],
  );
  const [nextCursor, setNextCursor] = useState<string | null>(
    initial.ok ? initial.nextCursor : null,
  );
  const [includeArchived, setIncludeArchived] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    initial.ok ? null : initial.error,
  );

  const basePath = `/api/organizations/${organizationId}/contacts`;

  const load = useCallback(
    async (opts: { cursor?: string; replace: boolean }) => {
      setLoading(true);
      setError(null);
      const qs = new URLSearchParams();
      if (includeArchived) qs.set("includeArchived", "true");
      qs.set("limit", "50");
      if (opts.cursor) qs.set("cursor", opts.cursor);
      const res = await orgApiJson(
        `${basePath}?${qs.toString()}`,
        zPaginatedContacts,
      );
      setLoading(false);
      if (!res.ok) {
        setError(`${res.error.code}: ${res.error.message}`);
        return;
      }
      if (opts.replace) {
        setContacts(res.data.contacts);
      } else {
        setContacts((prev) => [...prev, ...res.data.contacts]);
      }
      setNextCursor(res.data.nextCursor ?? null);
    },
    [basePath, includeArchived],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
          Contacts
        </h1>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="rounded border-zinc-300"
            />
            Include archived
          </label>
          <button
            type="button"
            className={btnSecondaryClass}
            disabled={loading}
            onClick={() => void load({ replace: true })}
          >
            Apply filter
          </button>
          <Link
            href={`/dashboard/${organizationId}/contacts/import`}
            className={btnSecondaryClass}
          >
            CSV import
          </Link>
          <Link href={`/dashboard/${organizationId}/contacts/new`} className={btnPrimaryClass}>
            Add contact
          </Link>
        </div>
      </div>

      {error ? (
        <div className={alertErrorClass} role="alert">
          {error}
        </div>
      ) : null}

      <div className={panelClass}>
        {loading && contacts.length === 0 ? (
          <p className="text-sm text-zinc-500">Loading contacts…</p>
        ) : contacts.length === 0 ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            No contacts yet. Use &quot;Add contact&quot; to create one.
          </p>
        ) : (
          <div className={tableWrapClass}>
            <table className="w-full min-w-[640px] border-collapse">
              <thead>
                <tr>
                  <th className={thClass}>Name</th>
                  <th className={thClass}>Phone</th>
                  <th className={thClass}>Email</th>
                  <th className={thClass}>Status</th>
                  <th className={thClass}>Archived</th>
                  <th className={thClass} />
                </tr>
              </thead>
              <tbody>
                {contacts.map((c) => {
                  const name =
                    [c.firstName, c.lastName].filter(Boolean).join(" ") ||
                    "—";
                  return (
                    <tr key={c.id}>
                      <td className={tdClass}>{name}</td>
                      <td className={`${tdClass} font-mono text-xs`}>
                        {c.phoneE164}
                      </td>
                      <td className={tdClass}>{c.email ?? "—"}</td>
                      <td className={tdClass}>{c.status}</td>
                      <td className={tdClass}>{c.archived ? "Yes" : "No"}</td>
                      <td className={tdClass}>
                        <Link
                          href={`/dashboard/${organizationId}/contacts/${c.id}`}
                          className="font-medium text-zinc-900 underline-offset-2 hover:underline dark:text-zinc-100"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {nextCursor ? (
          <div className="mt-4">
            <button
              type="button"
              className={btnSecondaryClass}
              disabled={loading}
              onClick={() => void load({ cursor: nextCursor, replace: false })}
            >
              {loading ? "Loading…" : "Load more"}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
