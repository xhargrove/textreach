"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { zPaginatedCampaignMessages } from "@/lib/api/org-api-schemas";
import { orgApiJson } from "@/lib/api/org-client";
import type { CampaignMessageRowDto } from "@/lib/campaigns/types";
import {
  alertErrorClass,
  btnSecondaryClass,
  panelClass,
  tableWrapClass,
  tdClass,
  thClass,
} from "@/app/dashboard/ui";

type Props = {
  organizationId: string;
  campaignId: string;
  campaignLabel: string;
  initial:
    | {
        ok: true;
        messages: CampaignMessageRowDto[];
        nextCursor?: string;
      }
    | { ok: false; error: string };
};

export function CampaignMessagesClient({
  organizationId,
  campaignId,
  campaignLabel,
  initial,
}: Props) {
  const [messages, setMessages] = useState<CampaignMessageRowDto[]>(
    initial.ok ? initial.messages : [],
  );
  const [nextCursor, setNextCursor] = useState<string | undefined>(
    initial.ok ? initial.nextCursor : undefined,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    initial.ok ? null : initial.error,
  );

  const basePath = `/api/organizations/${organizationId}/campaigns/${campaignId}/messages`;
  const backHref = `/dashboard/${organizationId}/campaigns/${campaignId}`;

  const load = useCallback(
    async (opts: { cursor?: string; replace: boolean }) => {
      setLoading(true);
      setError(null);
      const qs = new URLSearchParams();
      qs.set("limit", "50");
      if (opts.cursor) qs.set("cursor", opts.cursor);
      const res = await orgApiJson(`${basePath}?${qs}`, zPaginatedCampaignMessages);
      setLoading(false);
      if (!res.ok) {
        setError(`${res.error.code}: ${res.error.message}`);
        return;
      }
      if (opts.replace) {
        setMessages(res.data.messages);
      } else {
        setMessages((prev) => [...prev, ...res.data.messages]);
      }
      setNextCursor(res.data.nextCursor);
    },
    [basePath],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
            Delivery log
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            {campaignLabel}
          </p>
        </div>
        <Link href={backHref} className={btnSecondaryClass}>
          Back to campaign
        </Link>
      </div>

      {error ? (
        <div className={alertErrorClass} role="alert">
          {error}
        </div>
      ) : null}

      <div className={panelClass}>
        <div className={tableWrapClass}>
          <table className="min-w-full border-collapse">
            <thead>
              <tr>
                <th className={thClass}>Contact</th>
                <th className={thClass}>Status</th>
                <th className={thClass}>Twilio SID</th>
                <th className={thClass}>Error</th>
              </tr>
            </thead>
            <tbody>
              {messages.length === 0 ? (
                <tr>
                  <td className={tdClass} colSpan={4}>
                    No message rows for this campaign.
                  </td>
                </tr>
              ) : (
                messages.map((m) => (
                  <tr key={m.id}>
                    <td className={`${tdClass} font-mono text-xs`}>
                      {m.contactId}
                    </td>
                    <td className={tdClass}>{m.status}</td>
                    <td className={`${tdClass} font-mono text-xs`}>
                      {m.twilioMessageSid ?? "—"}
                    </td>
                    <td className={`${tdClass} text-red-700 dark:text-red-300`}>
                      {m.error ?? "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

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
