"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  zMessagingProfileResponse,
  zPhoneMutationResponse,
  zPhoneNumbersListResponse,
} from "@/lib/api/org-api-schemas";
import { formatOrgApiUserMessage } from "@/lib/api/format-org-api-user-message";
import { orgApiJson } from "@/lib/api/org-client";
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

const MESSAGING_SERVICE_SID_PATTERN = /^MG[0-9a-f]{32}$/i;
const TWILIO_PN_SID_PATTERN = /^PN[0-9a-f]{32}$/i;

function messagingServiceSidClientError(trimmed: string): string | null {
  if (trimmed === "") return null;
  if (!MESSAGING_SERVICE_SID_PATTERN.test(trimmed)) {
    return "Messaging Service SID must be MG followed by 32 hexadecimal characters (paste from Twilio → Messaging → Services).";
  }
  return null;
}

function twilioPnSidClientError(trimmed: string): string | null {
  if (trimmed === "") return null;
  if (!TWILIO_PN_SID_PATTERN.test(trimmed)) {
    return "Twilio phone SID must be PN followed by 32 hexadecimal characters.";
  }
  return null;
}

type PhoneRow = {
  id: string;
  e164: string;
  label: string | null;
  twilioSid: string | null;
  isDefault: boolean;
};

type Props = {
  organizationId: string;
  initialProfile: { messagingServiceSid: string | null };
  initialPhones: PhoneRow[];
};

export function MessagingSettingsClient({
  organizationId,
  initialProfile,
  initialPhones,
}: Props) {
  const router = useRouter();
  const base = `/api/organizations/${organizationId}`;
  const dashBase = `/dashboard/${organizationId}`;

  const [messagingServiceSid, setMessagingServiceSid] = useState(
    initialProfile.messagingServiceSid ?? "",
  );
  const [phones, setPhones] = useState<PhoneRow[]>(initialPhones);

  const [newE164, setNewE164] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [newTwilioSid, setNewTwilioSid] = useState("");
  const [newIsDefault, setNewIsDefault] = useState(false);

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function saveMessagingServiceSid() {
    setError(null);
    setSuccess(null);
    const trimmed = messagingServiceSid.trim();
    const mgErr = messagingServiceSidClientError(trimmed);
    if (mgErr) {
      setError(mgErr);
      return;
    }
    const payload: { messagingServiceSid?: string | null } = {};
    if (trimmed === "") {
      payload.messagingServiceSid = null;
    } else {
      payload.messagingServiceSid = trimmed;
    }
    setBusy("profile");
    const res = await orgApiJson(`${base}/messaging/profile`, zMessagingProfileResponse, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    setBusy(null);
    if (!res.ok) {
      setError(formatOrgApiUserMessage(res.error));
      return;
    }
    setMessagingServiceSid(res.data.profile.messagingServiceSid ?? "");
    setSuccess("Messaging profile saved.");
    router.refresh();
  }

  async function addPhone(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!newE164.trim()) {
      setError("Phone number (E.164) is required.");
      return;
    }
    const pnErr = twilioPnSidClientError(newTwilioSid.trim());
    if (pnErr) {
      setError(pnErr);
      return;
    }
    setBusy("add");
    const res = await orgApiJson(`${base}/messaging/phone-numbers`, zPhoneMutationResponse, {
      method: "POST",
      body: JSON.stringify({
        e164: newE164.trim(),
        label: newLabel.trim() || null,
        twilioSid: newTwilioSid.trim() || null,
        isDefault: newIsDefault,
      }),
    });
    setBusy(null);
    if (!res.ok) {
      setError(formatOrgApiUserMessage(res.error));
      return;
    }
    const listRes = await orgApiJson(
      `${base}/messaging/phone-numbers`,
      zPhoneNumbersListResponse,
    );
    if (listRes.ok) {
      setPhones(listRes.data.phoneNumbers);
    } else {
      const p = res.data.phoneNumber;
      setPhones((prev) => [
        ...prev,
        {
          id: p.id,
          e164: p.e164,
          label: p.label,
          twilioSid: p.twilioSid,
          isDefault: p.isDefault,
        },
      ]);
    }
    setNewE164("");
    setNewLabel("");
    setNewTwilioSid("");
    setNewIsDefault(false);
    setSuccess("Sending number added.");
    router.refresh();
  }

  async function setDefault(phoneNumberId: string) {
    setError(null);
    setSuccess(null);
    setBusy(phoneNumberId);
    const res = await orgApiJson(
      `${base}/messaging/phone-numbers/${phoneNumberId}`,
      zPhoneMutationResponse,
      {
        method: "PATCH",
        body: JSON.stringify({ isDefault: true }),
      },
    );
    setBusy(null);
    if (!res.ok) {
      setError(formatOrgApiUserMessage(res.error));
      return;
    }
    setPhones((prev) =>
      prev.map((p) => ({
        ...p,
        isDefault: p.id === phoneNumberId,
      })),
    );
    setSuccess("Default sending number updated.");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
          SMS sending settings
        </h1>
        <div className="flex flex-wrap gap-2">
          <Link href={`${dashBase}/inbox`} className={btnSecondaryClass}>
            Inbox
          </Link>
          <Link href={`${dashBase}/campaigns`} className={btnSecondaryClass}>
            Back to campaigns
          </Link>
          <Link href={`${dashBase}/contacts`} className={btnSecondaryClass}>
            Contacts
          </Link>
        </div>
      </div>

      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Campaigns need <strong>either</strong> a Twilio Messaging Service SID on the org profile,{" "}
        <strong>or</strong> a <strong>default</strong> sending phone number from the list below,{" "}
        <strong>or</strong> an explicit “From” choice on each campaign.
      </p>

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
        <h2 className="text-lg font-medium text-zinc-900 dark:text-zinc-50">
          Messaging Service (optional)
        </h2>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Twilio Messaging Service SID — must start with{" "}
          <code className="font-mono text-xs">MG</code> and match your Twilio console.
        </p>
        <div className="mt-4">
          <label className={labelClass} htmlFor="mg-sid">
            Messaging Service SID
          </label>
          <input
            id="mg-sid"
            className={inputClass}
            value={messagingServiceSid}
            onChange={(e) => setMessagingServiceSid(e.target.value)}
            placeholder="MGxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
            autoComplete="off"
          />
        </div>
        <button
          type="button"
          disabled={busy !== null}
          className={`${btnPrimaryClass} mt-4`}
          onClick={() => void saveMessagingServiceSid()}
        >
          {busy === "profile" ? "Saving…" : "Save messaging profile"}
        </button>
      </div>

      <div className={panelClass}>
        <h2 className="text-lg font-medium text-zinc-900 dark:text-zinc-50">
          Sending phone numbers
        </h2>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Use the same number as in Twilio. E.164 like <span className="font-mono">+15551234567</span>{" "}
          or 10-digit US (we normalize to +1…). Mark one as default for campaigns that don’t pick a
          specific sender. Each E.164 can only exist once in the whole system.
        </p>

        {phones.length === 0 ? (
          <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
            No numbers yet — add one below.
          </p>
        ) : (
          <div className={`${tableWrapClass} mt-4`}>
            <table className="min-w-full border-collapse">
              <thead>
                <tr>
                  <th className={thClass}>Number</th>
                  <th className={thClass}>Label</th>
                  <th className={thClass}>Default</th>
                  <th className={thClass} />
                </tr>
              </thead>
              <tbody>
                {phones.map((p) => (
                  <tr key={p.id}>
                    <td className={tdClass}>
                      <span className="font-mono">{p.e164}</span>
                    </td>
                    <td className={tdClass}>{p.label ?? "—"}</td>
                    <td className={tdClass}>{p.isDefault ? "Yes" : "—"}</td>
                    <td className={tdClass}>
                      {!p.isDefault ? (
                        <button
                          type="button"
                          disabled={busy !== null}
                          className="text-sm font-medium text-zinc-900 underline underline-offset-2 dark:text-zinc-100"
                          onClick={() => void setDefault(p.id)}
                        >
                          {busy === p.id ? "Updating…" : "Set as default"}
                        </button>
                      ) : (
                        <span className="text-sm text-zinc-500">Default</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <form className="mt-6 space-y-4 border-t border-zinc-200 pt-6 dark:border-zinc-800" onSubmit={addPhone}>
          <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">Add sending number</p>
          <div>
            <label className={labelClass} htmlFor="new-e164">
              E.164 <span className="text-red-600">*</span>
            </label>
            <input
              id="new-e164"
              className={inputClass}
              value={newE164}
              onChange={(e) => setNewE164(e.target.value)}
              placeholder="+15551234567"
              required
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="new-label">
              Label (optional)
            </label>
            <input
              id="new-label"
              className={inputClass}
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Main line"
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="new-pn">
              Twilio phone SID (optional)
            </label>
            <input
              id="new-pn"
              className={inputClass}
              value={newTwilioSid}
              onChange={(e) => setNewTwilioSid(e.target.value)}
              placeholder="PNxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-800 dark:text-zinc-200">
            <input
              type="checkbox"
              checked={newIsDefault}
              onChange={(e) => setNewIsDefault(e.target.checked)}
              className="rounded border-zinc-300"
            />
            Set as default sending number
          </label>
          <button
            type="submit"
            disabled={busy !== null}
            className={btnSecondaryClass}
          >
            {busy === "add" ? "Adding…" : "Add number"}
          </button>
        </form>
      </div>
    </div>
  );
}
