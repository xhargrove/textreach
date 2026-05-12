import { randomUUID } from "node:crypto";

import { ApiError } from "@/lib/api/errors";
import { normalizeToE164 } from "@/lib/contacts/phone";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  ProductionLogEvents,
  logProductionAlert,
  shortIdForLog,
  truncateForLog,
} from "@/lib/observability/production-log";
import { evaluateMessagingReadiness } from "./messaging-readiness";
import { getTwilioRestClient } from "./twilio-client";

function throwIfPostgresUniqueViolation(
  error: { code?: string; message?: string } | null,
  conflictMessage: string,
): void {
  if (!error) return;
  const code = error.code;
  const msg = error.message ?? "";
  if (code === "23505" || msg.includes("duplicate key") || msg.includes("unique constraint")) {
    throw ApiError.conflict(conflictMessage);
  }
}

type SendingPhoneNumberRow = {
  id: string;
  organizationId: string;
  e164: string;
  label: string | null;
  twilioSid: string | null;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
};

export function phoneToDto(row: SendingPhoneNumberRow) {
  return {
    id: row.id,
    organizationId: row.organizationId,
    e164: row.e164,
    label: row.label,
    twilioSid: row.twilioSid,
    isDefault: row.isDefault,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export type SendingPhoneNumberDto = ReturnType<typeof phoneToDto>;

export async function getMessagingProfile(organizationId: string) {
  const supabase = getSupabaseAdminClient();
  const { data: row, error } = await supabase
    .from("OrganizationMessagingProfile")
    .select("messagingServiceSid")
    .eq("organizationId", organizationId)
    .maybeSingle();
  if (error) {
    throw new Error(`Failed to load messaging profile: ${error.message}`);
  }
  return {
    messagingServiceSid: row?.messagingServiceSid ?? null,
  };
}

export async function updateMessagingProfile(
  organizationId: string,
  input: { messagingServiceSid?: string | null | "" },
) {
  if (input.messagingServiceSid === undefined) {
    return getMessagingProfile(organizationId);
  }

  const raw = input.messagingServiceSid;
  const normalized =
    raw === null || raw === "" ? null : raw.trim();

  if (
    normalized &&
    !/^MG[0-9a-f]{32}$/i.test(normalized)
  ) {
    throw ApiError.badRequest(
      "messagingServiceSid must be a Twilio Messaging Service SID (MG…).",
    );
  }

  const supabase = getSupabaseAdminClient();
  const { data: row, error } = await supabase
    .from("OrganizationMessagingProfile")
    .upsert(
      {
        organizationId,
        messagingServiceSid: normalized,
      },
      { onConflict: "organizationId" },
    )
    .select("messagingServiceSid")
    .single();
  if (error) {
    throw new Error(`Failed to update messaging profile: ${error.message}`);
  }

  return {
    messagingServiceSid: row.messagingServiceSid,
  };
}

export async function listSendingPhoneNumbers(organizationId: string) {
  const supabase = getSupabaseAdminClient();
  const { data: rows, error } = await supabase
    .from("SendingPhoneNumber")
    .select(
      "id,organizationId,e164,label,twilioSid,isDefault,createdAt,updatedAt",
    )
    .eq("organizationId", organizationId)
    .order("createdAt", { ascending: true });
  if (error) {
    throw new Error(`Failed to list sending phone numbers: ${error.message}`);
  }
  const list = rows ?? [];
  return list.map(phoneToDto);
}

export async function getSendingPhoneNumber(
  organizationId: string,
  phoneNumberId: string,
): Promise<SendingPhoneNumberDto | null> {
  const supabase = getSupabaseAdminClient();
  const { data: row, error } = await supabase
    .from("SendingPhoneNumber")
    .select(
      "id,organizationId,e164,label,twilioSid,isDefault,createdAt,updatedAt",
    )
    .eq("id", phoneNumberId)
    .eq("organizationId", organizationId)
    .maybeSingle();
  if (error) {
    throw new Error(`Failed to load sending phone number: ${error.message}`);
  }
  return row ? phoneToDto(row) : null;
}

export async function createSendingPhoneNumber(
  organizationId: string,
  input: {
    e164Raw: string;
    label?: string | null;
    twilioSid?: string | null;
    isDefault?: boolean;
  },
) {
  const e164 = normalizeToE164(input.e164Raw);
  if (!e164) {
    throw ApiError.badRequest(
      "Invalid phone; provide E.164 (+…) or a 10-digit US number.",
    );
  }

  if (input.twilioSid?.trim()) {
    const sid = input.twilioSid.trim();
    if (!/^PN[0-9a-f]{32}$/i.test(sid)) {
      throw ApiError.badRequest(
        "twilioSid must be a Twilio phone number SID (PN…).",
      );
    }
  }

  const supabase = getSupabaseAdminClient();
  const { count, error: countError } = await supabase
    .from("SendingPhoneNumber")
    .select("id", { count: "exact", head: true })
    .eq("organizationId", organizationId);
  if (countError) {
    throw new Error(`Failed to count sending phone numbers: ${countError.message}`);
  }
  const isDefault = count === 0 ? true : Boolean(input.isDefault);

  // `SendingPhoneNumber.e164` is globally unique (inbound routing is by To E.164 alone). Duplicate
  // e164 across orgs fails with P2002 — see prisma/schema and runApi CONFLICT mapping.
  if (isDefault) {
    const { error: clearDefaultError } = await supabase
      .from("SendingPhoneNumber")
      .update({ isDefault: false })
      .eq("organizationId", organizationId);
    if (clearDefaultError) {
      throw new Error(`Failed to clear default sender: ${clearDefaultError.message}`);
    }
  }

  const nowIso = new Date().toISOString();
  const id = randomUUID();
  const { data: row, error } = await supabase
    .from("SendingPhoneNumber")
    .insert({
      id,
      organizationId,
      e164,
      label: input.label?.trim() || null,
      twilioSid: input.twilioSid?.trim() || null,
      isDefault,
      createdAt: nowIso,
      updatedAt: nowIso,
    })
    .select(
      "id,organizationId,e164,label,twilioSid,isDefault,createdAt,updatedAt",
    )
    .single();
  if (error) {
    throwIfPostgresUniqueViolation(
      error,
      "This phone number is already registered as a sending number (E.164 must be unique).",
    );
    throw new Error(`Failed to create sending phone number: ${error.message}`);
  }
  return phoneToDto(row);
}

export async function updateSendingPhoneNumber(
  organizationId: string,
  phoneNumberId: string,
  input: {
    e164Raw?: string;
    label?: string | null;
    twilioSid?: string | null;
    isDefault?: boolean;
  },
) {
  const supabase = getSupabaseAdminClient();
  const { data: existing, error: existingError } = await supabase
    .from("SendingPhoneNumber")
    .select("id,e164")
    .eq("id", phoneNumberId)
    .eq("organizationId", organizationId)
    .maybeSingle();
  if (existingError) {
    throw new Error(`Failed to load sending phone number: ${existingError.message}`);
  }
  if (!existing) {
    throw ApiError.notFound("Phone number not found");
  }

  let e164 = existing.e164;
  if (input.e164Raw !== undefined) {
    const n = normalizeToE164(input.e164Raw);
    if (!n) {
      throw ApiError.badRequest(
        "Invalid phone; provide E.164 (+…) or a 10-digit US number.",
      );
    }
    e164 = n;
  }

  if (input.twilioSid !== undefined && input.twilioSid?.trim()) {
    const sid = input.twilioSid.trim();
    if (!/^PN[0-9a-f]{32}$/i.test(sid)) {
      throw ApiError.badRequest(
        "twilioSid must be a Twilio phone number SID (PN…).",
      );
    }
  }

  if (input.isDefault === true) {
    const { error: clearDefaultError } = await supabase
      .from("SendingPhoneNumber")
      .update({ isDefault: false })
      .eq("organizationId", organizationId);
    if (clearDefaultError) {
      throw new Error(`Failed to clear default sender: ${clearDefaultError.message}`);
    }
  }

  const { error: updateError } = await supabase
    .from("SendingPhoneNumber")
    .update({
      ...(input.e164Raw !== undefined ? { e164 } : {}),
      ...(input.label !== undefined ? { label: input.label?.trim() || null } : {}),
      ...(input.twilioSid !== undefined
        ? { twilioSid: input.twilioSid?.trim() || null }
        : {}),
      ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
    })
    .eq("id", phoneNumberId);
  if (updateError) {
    throwIfPostgresUniqueViolation(
      updateError,
      "This phone number is already registered as a sending number (E.164 must be unique).",
    );
    throw new Error(`Failed to update sending phone number: ${updateError.message}`);
  }

  const { count: defaultCount, error: defaultCountError } = await supabase
    .from("SendingPhoneNumber")
    .select("id", { count: "exact", head: true })
    .eq("organizationId", organizationId)
    .eq("isDefault", true);
  if (defaultCountError) {
    throw new Error(`Failed to count default senders: ${defaultCountError.message}`);
  }
  if ((defaultCount ?? 0) === 0) {
    const { data: first, error: firstError } = await supabase
      .from("SendingPhoneNumber")
      .select("id")
      .eq("organizationId", organizationId)
      .order("createdAt", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (firstError) {
      throw new Error(`Failed to load fallback sender: ${firstError.message}`);
    }
    if (first) {
      const { error: setFallbackError } = await supabase
        .from("SendingPhoneNumber")
        .update({ isDefault: true })
        .eq("id", first.id);
      if (setFallbackError) {
        throw new Error(`Failed to set fallback sender: ${setFallbackError.message}`);
      }
    }
  }

  const { data: row, error: rowError } = await supabase
    .from("SendingPhoneNumber")
    .select(
      "id,organizationId,e164,label,twilioSid,isDefault,createdAt,updatedAt",
    )
    .eq("id", phoneNumberId)
    .maybeSingle();
  if (rowError || !row) {
    throw new Error(`Failed to load updated sender: ${rowError?.message ?? "missing"}`);
  }
  return phoneToDto(row);
}

export async function deleteSendingPhoneNumber(
  organizationId: string,
  phoneNumberId: string,
) {
  const supabase = getSupabaseAdminClient();
  const { data: existing, error: existingError } = await supabase
    .from("SendingPhoneNumber")
    .select("id,isDefault")
    .eq("id", phoneNumberId)
    .eq("organizationId", organizationId)
    .maybeSingle();
  if (existingError) {
    throw new Error(`Failed to load sender for deletion: ${existingError.message}`);
  }
  if (!existing) {
    throw ApiError.notFound("Phone number not found");
  }

  const wasDefault = existing.isDefault;

  const { error: deleteError } = await supabase
    .from("SendingPhoneNumber")
    .delete()
    .eq("id", phoneNumberId);
  if (deleteError) {
    throw new Error(`Failed to delete sender: ${deleteError.message}`);
  }

  if (wasDefault) {
    const { data: next, error: nextError } = await supabase
      .from("SendingPhoneNumber")
      .select("id")
      .eq("organizationId", organizationId)
      .order("createdAt", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (nextError) {
      throw new Error(`Failed to find replacement default sender: ${nextError.message}`);
    }
    if (next) {
      const { error: updateError } = await supabase
        .from("SendingPhoneNumber")
        .update({ isDefault: true })
        .eq("id", next.id);
      if (updateError) {
        throw new Error(`Failed to set replacement default sender: ${updateError.message}`);
      }
    }
  }
}

function isTwilioHttpError(
  e: unknown,
): e is { status: number; message?: string } {
  return (
    typeof e === "object" &&
    e !== null &&
    "status" in e &&
    typeof (e as { status: unknown }).status === "number"
  );
}

/**
 * Sends a single SMS via Twilio using the org Messaging Service SID or default From number.
 * When `sendingPhoneNumberId` is set, sends from that org-owned number (ignores MG/default for this message).
 * Performs real API calls; fails fast when env or org sender configuration is incomplete.
 */
export async function sendOrgOutboundSms(
  organizationId: string,
  input: {
    toE164: string;
    body: string;
    sendingPhoneNumberId?: string | null;
  },
): Promise<{ messageSid: string; fromE164: string }> {
  const readiness = await evaluateMessagingReadiness(organizationId, {
    sendingPhoneNumberId: input.sendingPhoneNumberId,
  });
  if (!readiness.ready) {
    logProductionAlert({
      event: ProductionLogEvents.MESSAGING_SEND_NOT_READY,
      organizationId,
      reasonCount: readiness.reasons.length,
      reasonsPreview: truncateForLog(readiness.reasons.join(" | "), 450),
      explicitSenderIdSuffix: shortIdForLog(
        input.sendingPhoneNumberId ?? undefined,
      ),
    });
    throw new ApiError(
      422,
      "MESSAGING_NOT_READY",
      readiness.reasons.join(" "),
    );
  }

  const to = normalizeToE164(input.toE164);
  if (!to) {
    throw ApiError.badRequest(
      "Invalid destination phone; use E.164 (+…) or a 10-digit US number.",
    );
  }

  const supabase = getSupabaseAdminClient();

  const explicitPhone =
    input.sendingPhoneNumberId?.trim() != null &&
    input.sendingPhoneNumberId.trim() !== ""
      ? await supabase
          .from("SendingPhoneNumber")
          .select("e164")
          .eq("id", input.sendingPhoneNumberId.trim())
          .eq("organizationId", organizationId)
          .maybeSingle()
      : null;
  const explicitPhoneData = explicitPhone?.data ?? null;
  const explicitPhoneError = explicitPhone?.error ?? null;
  if (explicitPhoneError) {
    logProductionAlert({
      event: ProductionLogEvents.MESSAGING_SEND_DB_ERROR,
      organizationId,
      operation: "select_explicit_sending_phone",
      message: truncateForLog(explicitPhoneError.message),
    });
    throw new Error(`Failed to load explicit sender: ${explicitPhoneError.message}`);
  }

  if (input.sendingPhoneNumberId?.trim() && !explicitPhoneData) {
    logProductionAlert({
      event: ProductionLogEvents.MESSAGING_SEND_INVALID_EXPLICIT_SENDER,
      organizationId,
      sendingPhoneNumberIdSuffix: shortIdForLog(input.sendingPhoneNumberId),
    });
    throw ApiError.notFound("Sending phone number not found");
  }

  const { data: profile, error: profileError } = await supabase
    .from("OrganizationMessagingProfile")
    .select("messagingServiceSid")
    .eq("organizationId", organizationId)
    .maybeSingle();
  if (profileError) {
    logProductionAlert({
      event: ProductionLogEvents.MESSAGING_SEND_DB_ERROR,
      organizationId,
      operation: "select_org_messaging_profile",
      message: truncateForLog(profileError.message),
    });
    throw new Error(`Failed to load messaging profile: ${profileError.message}`);
  }
  const messagingServiceSid = profile?.messagingServiceSid?.trim();

  const { data: defaultPhone, error: defaultPhoneError } = await supabase
    .from("SendingPhoneNumber")
    .select("e164")
    .eq("organizationId", organizationId)
    .eq("isDefault", true)
    .maybeSingle();
  if (defaultPhoneError) {
    logProductionAlert({
      event: ProductionLogEvents.MESSAGING_SEND_DB_ERROR,
      organizationId,
      operation: "select_default_sending_phone",
      message: truncateForLog(defaultPhoneError.message),
    });
    throw new Error(`Failed to load default sender: ${defaultPhoneError.message}`);
  }

  const client = getTwilioRestClient();

  try {
    if (explicitPhoneData?.e164) {
      const msg = await client.messages.create({
        body: input.body,
        to,
        from: explicitPhoneData.e164,
      });
      const from =
        typeof msg.from === "string" ? msg.from : explicitPhoneData.e164;
      return { messageSid: msg.sid, fromE164: from };
    }

    if (messagingServiceSid) {
      const msg = await client.messages.create({
        body: input.body,
        to,
        messagingServiceSid,
      });
      const from =
        typeof msg.from === "string" && msg.from.length > 0
          ? msg.from
          : defaultPhone?.e164 ?? "";
      if (!from) {
        logProductionAlert({
          event: ProductionLogEvents.MESSAGING_TWILIO_MISSING_FROM,
          organizationId,
          mode: "messaging_service",
        });
        throw new ApiError(
          500,
          "INTERNAL_ERROR",
          "Twilio did not return a From number for this send.",
        );
      }
      return { messageSid: msg.sid, fromE164: from };
    }

    if (defaultPhone?.e164) {
      const msg = await client.messages.create({
        body: input.body,
        to,
        from: defaultPhone.e164,
      });
      const from = typeof msg.from === "string" ? msg.from : defaultPhone.e164;
      return { messageSid: msg.sid, fromE164: from };
    }
  } catch (e: unknown) {
    if (isTwilioHttpError(e)) {
      const msg =
        typeof e.message === "string" ? e.message : "Twilio request failed";
      logProductionAlert({
        event: ProductionLogEvents.MESSAGING_TWILIO_OUTBOUND_ERROR,
        organizationId,
        httpStatus: e.status,
        message: truncateForLog(msg, 350),
      });
      if (e.status >= 400 && e.status < 500) {
        throw ApiError.badRequest(msg);
      }
      throw new ApiError(502, "TWILIO_ERROR", msg);
    }
    throw e;
  }

  logProductionAlert({
    event: ProductionLogEvents.MESSAGING_CONFIG_INCONSISTENT,
    organizationId,
  });
  throw new ApiError(
    500,
    "INTERNAL_ERROR",
    "Messaging configuration is inconsistent",
  );
}
