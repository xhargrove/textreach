"use client";

import Link from "next/link";
import { useState } from "react";
import { zContactMutationResponse } from "@/lib/api/org-api-schemas";
import { formatOrgApiUserMessage } from "@/lib/api/format-org-api-user-message";
import { orgApiJson } from "@/lib/api/org-client";
import type { ContactDto, ListSummary, TagSummary } from "@/lib/contacts/types";
import {
  alertErrorClass,
  alertSuccessClass,
  btnPrimaryClass,
  btnSecondaryClass,
  inputClass,
  labelClass,
  panelClass,
} from "@/app/dashboard/ui";

export type ContactDetailInitial =
  | {
      ok: true;
      contact: ContactDto;
      lists: ListSummary[];
      tags: TagSummary[];
    }
  | { ok: false; error: string };

type Props = {
  organizationId: string;
  contactId: string;
  initial: ContactDetailInitial;
};

export function ContactDetailClient({
  organizationId,
  contactId,
  initial,
}: Props) {
  const [contact, setContact] = useState<ContactDto | null>(
    initial.ok ? initial.contact : null,
  );
  const [allLists] = useState<ListSummary[]>(initial.ok ? initial.lists : []);
  const [allTags] = useState<TagSummary[]>(initial.ok ? initial.tags : []);
  const [error, setError] = useState<string | null>(
    initial.ok ? null : initial.error,
  );
  const [info, setInfo] = useState<string | null>(null);

  const [firstName, setFirstName] = useState(
    initial.ok ? initial.contact.firstName ?? "" : "",
  );
  const [lastName, setLastName] = useState(
    initial.ok ? initial.contact.lastName ?? "" : "",
  );
  const [email, setEmail] = useState(
    initial.ok ? initial.contact.email ?? "" : "",
  );
  const [phone, setPhone] = useState(
    initial.ok ? initial.contact.phoneRaw ?? initial.contact.phoneE164 : "",
  );
  const [source, setSource] = useState(
    initial.ok ? initial.contact.source ?? "" : "",
  );
  const [notes, setNotes] = useState(
    initial.ok ? initial.contact.notes ?? "" : "",
  );
  const [status, setStatus] = useState<"ACTIVE" | "UNSUBSCRIBED">(
    initial.ok ? initial.contact.status : "ACTIVE",
  );
  const [saving, setSaving] = useState(false);
  const [listBusy, setListBusy] = useState<string | null>(null);
  const [tagBusy, setTagBusy] = useState<string | null>(null);

  const contactUrl = `/api/organizations/${organizationId}/contacts/${contactId}`;

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setSaving(true);

    const body: Record<string, unknown> = {
      phone: phone.trim(),
      status,
    };
    if (firstName.trim()) body.firstName = firstName.trim();
    else body.firstName = null;
    if (lastName.trim()) body.lastName = lastName.trim();
    else body.lastName = null;
    if (email.trim()) body.email = email.trim();
    else body.email = null;
    if (source.trim()) body.source = source.trim();
    else body.source = null;
    if (notes.trim()) body.notes = notes.trim();
    else body.notes = null;

    const res = await orgApiJson(contactUrl, zContactMutationResponse, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
    setSaving(false);
    if (!res.ok) {
      setError(formatOrgApiUserMessage(res.error));
      return;
    }
    setContact(res.data.contact);
    setInfo("Contact updated.");
  }

  async function setArchived(archived: boolean) {
    setError(null);
    setInfo(null);
    setSaving(true);
    const res = await orgApiJson(contactUrl, zContactMutationResponse, {
      method: "PATCH",
      body: JSON.stringify({ archived }),
    });
    setSaving(false);
    if (!res.ok) {
      setError(formatOrgApiUserMessage(res.error));
      return;
    }
    setContact(res.data.contact);
    setInfo(archived ? "Contact archived." : "Contact restored.");
  }

  async function toggleList(listId: string, has: boolean) {
    setListBusy(listId);
    setError(null);
    const res = has
      ? await orgApiJson(
          `${contactUrl}/lists/${listId}`,
          zContactMutationResponse,
          { method: "DELETE" },
        )
      : await orgApiJson(`${contactUrl}/lists`, zContactMutationResponse, {
          method: "POST",
          body: JSON.stringify({ listId }),
        });
    setListBusy(null);
    if (!res.ok) {
      setError(formatOrgApiUserMessage(res.error));
      return;
    }
    setContact(res.data.contact);
    setInfo("Lists updated.");
  }

  async function toggleTag(tagId: string, has: boolean) {
    setTagBusy(tagId);
    setError(null);
    const res = has
      ? await orgApiJson(
          `${contactUrl}/tags/${tagId}`,
          zContactMutationResponse,
          { method: "DELETE" },
        )
      : await orgApiJson(`${contactUrl}/tags`, zContactMutationResponse, {
          method: "POST",
          body: JSON.stringify({ tagId }),
        });
    setTagBusy(null);
    if (!res.ok) {
      setError(formatOrgApiUserMessage(res.error));
      return;
    }
    setContact(res.data.contact);
    setInfo("Tags updated.");
  }

  if (!contact) {
    return (
      <div className={alertErrorClass} role="alert">
        {error ?? "Contact not found."}
      </div>
    );
  }

  const listIds = new Set(contact.lists.map((l) => l.id));
  const tagIds = new Set(contact.tags.map((t) => t.id));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
          Contact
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
      {info ? (
        <div className={alertSuccessClass} role="status">
          {info}
        </div>
      ) : null}

      <section className={panelClass}>
        <h2 className="mb-4 text-lg font-medium text-zinc-900 dark:text-zinc-50">
          Details
        </h2>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-zinc-500 dark:text-zinc-400">ID</dt>
            <dd className="font-mono text-zinc-900 dark:text-zinc-100">
              {contact.id}
            </dd>
          </div>
          <div>
            <dt className="text-zinc-500 dark:text-zinc-400">E.164</dt>
            <dd className="font-mono text-zinc-900 dark:text-zinc-100">
              {contact.phoneE164}
            </dd>
          </div>
          <div>
            <dt className="text-zinc-500 dark:text-zinc-400">Created</dt>
            <dd className="font-mono text-xs text-zinc-800 dark:text-zinc-200">
              {contact.createdAt}
            </dd>
          </div>
          <div>
            <dt className="text-zinc-500 dark:text-zinc-400">Updated</dt>
            <dd className="font-mono text-xs text-zinc-800 dark:text-zinc-200">
              {contact.updatedAt}
            </dd>
          </div>
        </dl>
      </section>

      <form onSubmit={(e) => void onSave(e)} className={panelClass}>
        <h2 className="mb-4 text-lg font-medium text-zinc-900 dark:text-zinc-50">
          Edit
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="edit-firstName">
              First name
            </label>
            <input
              id="edit-firstName"
              className={inputClass}
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="edit-lastName">
              Last name
            </label>
            <input
              id="edit-lastName"
              className={inputClass}
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />
          </div>
        </div>
        <div className="mt-4">
          <label className={labelClass} htmlFor="edit-phone">
            Phone (re-normalized on save)
          </label>
          <input
            id="edit-phone"
            required
            className={inputClass}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>
        <div className="mt-4">
          <label className={labelClass} htmlFor="edit-email">
            Email
          </label>
          <input
            id="edit-email"
            type="email"
            className={inputClass}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="mt-4">
          <label className={labelClass} htmlFor="edit-status">
            Status
          </label>
          <select
            id="edit-status"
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
          <label className={labelClass} htmlFor="edit-source">
            Source
          </label>
          <input
            id="edit-source"
            className={inputClass}
            value={source}
            onChange={(e) => setSource(e.target.value)}
          />
        </div>
        <div className="mt-4">
          <label className={labelClass} htmlFor="edit-notes">
            Notes
          </label>
          <textarea
            id="edit-notes"
            rows={4}
            className={inputClass}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={saving}
            className={btnPrimaryClass}
          >
            {saving ? "Saving…" : "Save changes"}
          </button>
          {contact.archived ? (
            <button
              type="button"
              className={btnSecondaryClass}
              disabled={saving}
              onClick={() => void setArchived(false)}
            >
              Restore
            </button>
          ) : (
            <button
              type="button"
              className={btnSecondaryClass}
              disabled={saving}
              onClick={() => void setArchived(true)}
            >
              Archive
            </button>
          )}
        </div>
      </form>

      <section className={panelClass}>
        <h2 className="mb-4 text-lg font-medium text-zinc-900 dark:text-zinc-50">
          Lists
        </h2>
        {allLists.length === 0 ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            No lists yet. Lists group contacts for campaigns; once they exist in
            your organization (for example via the API), you can assign this
            contact here.
          </p>
        ) : (
          <ul className="space-y-2">
            {allLists.map((list) => {
              const has = listIds.has(list.id);
              return (
                <li key={list.id} className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    id={`list-${list.id}`}
                    checked={has}
                    disabled={listBusy === list.id}
                    onChange={() => void toggleList(list.id, has)}
                    className="rounded border-zinc-300"
                  />
                  <label
                    htmlFor={`list-${list.id}`}
                    className="text-sm text-zinc-800 dark:text-zinc-200"
                  >
                    {list.name}
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={panelClass}>
        <h2 className="mb-4 text-lg font-medium text-zinc-900 dark:text-zinc-50">
          Tags
        </h2>
        {allTags.length === 0 ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            No tags yet. Tags label contacts for filtering and campaign audiences;
            create them in your org (for example via the API), then assign them
            here.
          </p>
        ) : (
          <ul className="space-y-2">
            {allTags.map((tag) => {
              const has = tagIds.has(tag.id);
              return (
                <li key={tag.id} className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    id={`tag-${tag.id}`}
                    checked={has}
                    disabled={tagBusy === tag.id}
                    onChange={() => void toggleTag(tag.id, has)}
                    className="rounded border-zinc-300"
                  />
                  <label
                    htmlFor={`tag-${tag.id}`}
                    className="text-sm text-zinc-800 dark:text-zinc-200"
                  >
                    {tag.name}
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
