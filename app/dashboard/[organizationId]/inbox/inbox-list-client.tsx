"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { zPaginatedConversations } from "@/lib/api/org-api-schemas";
import { formatOrgApiUserMessage } from "@/lib/api/format-org-api-user-message";
import { orgApiJson } from "@/lib/api/org-client";
import type { SmsConversationSummaryDto } from "@/lib/inbox/types";
import {
  alertErrorClass,
  btnPrimaryClass,
  btnSecondaryClass,
  emptyStateClass,
  panelClass,
  tableWrapClass,
  tdClass,
  thClass,
} from "@/app/dashboard/ui";

export type InboxListInitial =
  | {
      ok: true;
      conversations: SmsConversationSummaryDto[];
      nextCursor?: string;
    }
  | { ok: false; error: string };

type Props = {
  organizationId: string;
  initial: InboxListInitial;
};

export function InboxListClient({ organizationId, initial }: Props) {
  const [rows, setRows] = useState<SmsConversationSummaryDto[]>(
    initial.ok ? initial.conversations : [],
  );
  const [nextCursor, setNextCursor] = useState<string | undefined>(
    initial.ok ? initial.nextCursor : undefined,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    initial.ok ? null : initial.error,
  );

  const basePath = `/api/organizations/${organizationId}/conversations`;
  const dashBase = `/dashboard/${organizationId}/inbox`;

  const load = useCallback(
    async (opts: { cursor?: string; replace: boolean }) => {
      setLoading(true);
      setError(null);
      const qs = new URLSearchParams();
      qs.set("limit", "50");
      if (opts.cursor) qs.set("cursor", opts.cursor);
      const res = await orgApiJson(`${basePath}?${qs}`, zPaginatedConversations);
      setLoading(false);
      if (!res.ok) {
        setError(formatOrgApiUserMessage(res.error));
        return;
      }
      if (opts.replace) {
        setRows(res.data.conversations);
      } else {
        setRows((prev) => [...prev, ...res.data.conversations]);
      }
      setNextCursor(res.data.nextCursor);
    },
    [basePath],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
          Inbox
        </h1>
        <Link
          href={`/dashboard/${organizationId}/contacts`}
          className={btnSecondaryClass}
        >
          Contacts
        </Link>
      </div>

      {error ? (
        <div className={alertErrorClass} role="alert">
          {error}
        </div>
      ) : null}

      <div className={panelClass}>
        {rows.length === 0 ? (
          <div className={emptyStateClass}>
            <p className="font-medium text-zinc-800 dark:text-zinc-200">
              No conversations yet
            </p>
            <p className="mt-2">
              When contacts reply to SMS sent from TextReach, threads show up here. Configure a sending number or Messaging Service first.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link
                href={`/dashboard/${organizationId}/settings/messaging`}
                className={btnPrimaryClass}
              >
                SMS settings
              </Link>
              <Link
                href={`/dashboard/${organizationId}/campaigns`}
                className={btnSecondaryClass}
              >
                Campaigns
              </Link>
            </div>
          </div>
        ) : (
          <div className={`relative ${tableWrapClass}`} aria-busy={loading}>
            {loading ? (
              <div
                className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-white/70 dark:bg-zinc-950/70"
                role="status"
              >
                <span className="text-sm text-zinc-600 dark:text-zinc-400">
                  Loading…
                </span>
              </div>
            ) : null}
            <table className="min-w-full border-collapse">
              <thead>
                <tr>
                  <th className={thClass}>From</th>
                  <th className={thClass}>Preview</th>
                  <th className={thClass}>Updated</th>
                  <th className={thClass} />
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td className={tdClass}>
                      <Link
                        href={`${dashBase}/${c.id}`}
                        className="font-medium text-zinc-900 hover:underline dark:text-zinc-100"
                      >
                        {c.contactDisplay ?? c.participantPhoneE164}
                      </Link>
                      <p className="font-mono text-xs text-zinc-500">
                        {c.participantPhoneE164}
                      </p>
                    </td>
                    <td className={tdClass}>
                      {c.lastMessagePreview ? (
                        <span className="line-clamp-2 text-sm text-zinc-700 dark:text-zinc-300">
                          {c.lastMessagePreview.direction === "OUTBOUND"
                            ? "You: "
                            : ""}
                          {c.lastMessagePreview.body}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className={`${tdClass} font-mono text-xs`}>
                      {new Date(c.updatedAt).toLocaleString()}
                    </td>
                    <td className={tdClass}>
                      <Link
                        href={`${dashBase}/${c.id}`}
                        className="text-sm text-zinc-600 underline dark:text-zinc-400"
                      >
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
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
