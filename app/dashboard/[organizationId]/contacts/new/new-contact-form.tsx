"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { zContactMutationResponse } from "@/lib/api/org-api-schemas";
import { orgApiJson } from "@/lib/api/org-client";
import {
  alertErrorClass,
  alertSuccessClass,
  btnPrimaryClass,
  btnSecondaryClass,
  inputClass,
  labelClass,
  panelClass,
} from "@/app/dashboard/ui";
import Link from "next/link";

type Props = {
  organizationId: string;
};

export function NewContactForm({ organizationId }: Props) {
  const router = useRouter();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [source, setSource] = useState("");
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<"ACTIVE" | "UNSUBSCRIBED">("ACTIVE");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);

    const body: Record<string, unknown> = {
      phone: phone.trim(),
      status,
    };
    if (firstName.trim()) body.firstName = firstName.trim();
    if (lastName.trim()) body.lastName = lastName.trim();
    if (email.trim()) body.email = email.trim();
    if (source.trim()) body.source = source.trim();
    if (notes.trim()) body.notes = notes.trim();

    const res = await orgApiJson(
      `/api/organizations/${organizationId}/contacts`,
      zContactMutationResponse,
      { method: "POST", body: JSON.stringify(body) },
    );
    setSubmitting(false);

    if (!res.ok) {
      setError(`${res.error.code}: ${res.error.message}`);
      return;
    }

    setSuccess("Contact created.");
    router.push(
      `/dashboard/${organizationId}/contacts/${res.data.contact.id}`,
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
          Add contact
        </h1>
        <Link
          href={`/dashboard/${organizationId}/contacts`}
          className={btnSecondaryClass}
        >
          Back to list
        </Link>
      </div>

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

      <form onSubmit={(e) => void onSubmit(e)} className={panelClass}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="firstName">
              First name
            </label>
            <input
              id="firstName"
              className={inputClass}
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              autoComplete="given-name"
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="lastName">
              Last name
            </label>
            <input
              id="lastName"
              className={inputClass}
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              autoComplete="family-name"
            />
          </div>
        </div>

        <div className="mt-4">
          <label className={labelClass} htmlFor="phone">
            Phone <span className="text-red-600">*</span>
          </label>
          <input
            id="phone"
            required
            className={inputClass}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+15551234567 or 5551234567"
            autoComplete="tel"
          />
        </div>

        <div className="mt-4">
          <label className={labelClass} htmlFor="email">
            Email
          </label>
          <input
            id="email"
            type="email"
            className={inputClass}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
        </div>

        <div className="mt-4">
          <label className={labelClass} htmlFor="status">
            Status
          </label>
          <select
            id="status"
            className={inputClass}
            value={status}
            onChange={(e) =>
              setStatus(e.target.value as "ACTIVE" | "UNSUBSCRIBED")
            }
          >
            <option value="ACTIVE">ACTIVE</option>
            <option value="UNSUBSCRIBED">UNSUBSCRIBED</option>
          </select>
        </div>

        <div className="mt-4">
          <label className={labelClass} htmlFor="source">
            Source
          </label>
          <input
            id="source"
            className={inputClass}
            value={source}
            onChange={(e) => setSource(e.target.value)}
          />
        </div>

        <div className="mt-4">
          <label className={labelClass} htmlFor="notes">
            Notes
          </label>
          <textarea
            id="notes"
            rows={4}
            className={inputClass}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className="mt-6 flex gap-3">
          <button
            type="submit"
            disabled={submitting}
            className={btnPrimaryClass}
          >
            {submitting ? "Saving…" : "Create contact"}
          </button>
        </div>
      </form>
    </div>
  );
}
