"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import {
  zConversationReplyResponse,
  zPaginatedThreadMessages,
} from "@/lib/api/org-api-schemas";
import { formatOrgApiUserMessage } from "@/lib/api/format-org-api-user-message";
import { orgApiJson } from "@/lib/api/org-client";
import type {
  SmsConversationDetailDto,
  SmsConversationMessageDto,
} from "@/lib/inbox/types";
import {
  alertErrorClass,
  alertSuccessClass,
  btnPrimaryClass,
  btnSecondaryClass,
  inputClass,
  labelClass,
  panelClass,
} from "@/app/dashboard/ui";

type PhoneChoice = {
  id: string;
  e164: string;
  label: string | null;
  isDefault: boolean;
};

export type InboxThreadInitial =
  | {
      ok: true;
      conversation: SmsConversationDetailDto;
      messages: SmsConversationMessageDto[];
      nextOlderCursor?: string;
      phoneChoices: PhoneChoice[];
      phonesError: string | null;
    }
  | { ok: false; error: string };

type Props = {
  organizationId: string;
  conversationId: string;
  initial: InboxThreadInitial;
};

export function InboxThreadClient({
  organizationId,
  conversationId,
  initial,
}: Props) {
  const router = useRouter();
  const dashBase = `/dashboard/${organizationId}/inbox`;
  const apiBase = `/api/organizations/${organizationId}/conversations/${conversationId}`;

  const [messages, setMessages] = useState<SmsConversationMessageDto[]>(() =>
    initial.ok ? initial.messages : [],
  );
  const [nextOlder, setNextOlder] = useState<string | undefined>(() =>
    initial.ok ? initial.nextOlderCursor : undefined,
  );
  const [replyBody, setReplyBody] = useState("");
  const [sendingPhoneId, setSendingPhoneId] = useState("");
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(
    initial.ok ? null : initial.error,
  );
  const [success, setSuccess] = useState<string | null>(null);

  const loadOlder = useCallback(async () => {
    if (!nextOlder) {
      return;
    }
    setLoadingOlder(true);
    setError(null);
    const qs = new URLSearchParams();
    qs.set("limit", "50");
    qs.set("beforeCreatedAt", nextOlder);
    const res = await orgApiJson(
      `${apiBase}/messages?${qs}`,
      zPaginatedThreadMessages,
    );
    setLoadingOlder(false);
    if (!res.ok) {
      setError(formatOrgApiUserMessage(res.error));
      return;
    }
    setMessages((prev) => {
      const existing = new Set(prev.map((m) => m.id));
      const older = res.data.messages.filter((m) => !existing.has(m.id));
      return [...older, ...prev];
    });
    setNextOlder(res.data.nextOlderCursor);
  }, [apiBase, nextOlder]);

  const sendReply = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      setSuccess(null);
      const body = replyBody.trim();
      if (!body) {
        setError("Enter a message to send.");
        return;
      }
      setSending(true);
      const payload: Record<string, unknown> = { body };
      if (sendingPhoneId) {
        payload.sendingPhoneNumberId = sendingPhoneId;
      }
      const res = await orgApiJson(
        `${apiBase}/reply`,
        zConversationReplyResponse,
        { method: "POST", body: JSON.stringify(payload) },
      );
      setSending(false);
      if (!res.ok) {
        setError(formatOrgApiUserMessage(res.error));
        router.refresh();
        return;
      }
      setReplyBody("");
      setSuccess("Sent.");
      router.refresh();
    },
    [apiBase, replyBody, router, sendingPhoneId],
  );

  if (!initial.ok) {
    return (
      <div className={alertErrorClass} role="alert">
        {initial.error}
      </div>
    );
  }

  const { conversation, phoneChoices, phonesError } = initial;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
            {conversation.contactDisplay ?? conversation.participantPhoneE164}
          </h1>
          <p className="font-mono text-sm text-zinc-500">
            {conversation.participantPhoneE164}
          </p>
        </div>
        <Link href={dashBase} className={btnSecondaryClass}>
          Back to inbox
        </Link>
      </div>

      {phonesError ? (
        <div
          className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
          role="status"
        >
          Could not load sender choices: {phonesError}
        </div>
      ) : null}

      {error ? (
        <div className={alertErrorClass} role="alert">
          {error}
        </div>
      ) : null}
      {success ? (
        <div className={alertSuccessClass} role="status">
          {success}
        </div>
      ) : null}

      <div className={panelClass}>
        {nextOlder ? (
          <div className="mb-4">
            <button
              type="button"
              className={btnSecondaryClass}
              disabled={loadingOlder}
              onClick={() => void loadOlder()}
            >
              {loadingOlder ? "Loading…" : "Load older messages"}
            </button>
          </div>
        ) : null}

        <ul className="space-y-3">
          {messages.length === 0 ? (
            <li className="text-sm text-zinc-500">No messages in this thread.</li>
          ) : (
            messages.map((m) => (
              <li
                key={m.id}
                className={`rounded-lg border px-3 py-2 text-sm ${
                  m.direction === "OUTBOUND"
                    ? "ml-8 border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900"
                    : "mr-8 border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-950"
                }`}
              >
                <div className="flex flex-wrap justify-between gap-2 text-xs text-zinc-500">
                  <span>
                    {m.direction === "OUTBOUND" ? "Outbound" : "Inbound"} ·{" "}
                    {m.fromE164} → {m.toE164}
                  </span>
                  <span className="font-mono">
                    {new Date(m.createdAt).toLocaleString()}
                  </span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-zinc-900 dark:text-zinc-100">
                  {m.body}
                </p>
                {m.providerError ? (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                    {m.providerError}
                  </p>
                ) : null}
              </li>
            ))
          )}
        </ul>
      </div>

      <form onSubmit={(e) => void sendReply(e)} className={panelClass}>
        <h2 className="text-lg font-medium text-zinc-900 dark:text-zinc-50">
          Reply
        </h2>
        <p className="mt-1 text-sm text-zinc-500">
          Uses the same Twilio path as other outbound SMS (messaging profile /
          sending numbers).
        </p>
        {phoneChoices.length > 0 ? (
          <div className="mt-4">
            <label className={labelClass} htmlFor="reply-from">
              From (optional)
            </label>
            <select
              id="reply-from"
              className={inputClass}
              value={sendingPhoneId}
              onChange={(e) => setSendingPhoneId(e.target.value)}
            >
              <option value="">Default (inbox number / profile)</option>
              {phoneChoices.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.e164}
                  {p.label ? ` — ${p.label}` : ""}
                  {p.isDefault ? " (default)" : ""}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <div className="mt-4">
          <label className={labelClass} htmlFor="reply-body">
            Message
          </label>
          <textarea
            id="reply-body"
            required
            rows={4}
            maxLength={1600}
            className={inputClass}
            value={replyBody}
            onChange={(e) => setReplyBody(e.target.value)}
          />
        </div>
        <div className="mt-4">
          <button
            type="submit"
            disabled={sending}
            className={btnPrimaryClass}
          >
            {sending ? "Sending…" : "Send reply"}
          </button>
        </div>
      </form>
    </div>
  );
}
