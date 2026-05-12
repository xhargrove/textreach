import { SmsMessageDirection } from "@/lib/enums/canonical";
import { ApiError } from "@/lib/api/errors";
import { normalizeToE164 } from "@/lib/contacts/phone";
import { formatOutboundSendFailure } from "@/lib/campaigns/campaign-errors";
import { sendOrgOutboundSms } from "@/lib/messaging/messaging-service";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  TwilioInboundLogEvents,
  logTwilioInboundError,
  logTwilioInboundWarn,
  twilioInboundErrorSummary,
} from "./twilio-inbound-log";
import { EMPTY_SMS_TWIML } from "./twilio-sms-webhook";
import type {
  SmsConversationDetailDto,
  SmsConversationMessageDto,
  SmsConversationSummaryDto,
} from "./types";

function contactDisplayName(
  c: { firstName: string | null; lastName: string | null } | null,
): string | null {
  if (!c) {
    return null;
  }
  const parts = [c.firstName, c.lastName].filter(Boolean);
  return parts.length > 0 ? parts.join(" ") : null;
}

/** PostgREST `count` aggregate shape vs legacy `{ messages: n }` helper shape. */
function inboxMessageCount(
  raw:
    | { messages: number }
    | { count: number }
    | { count: number }[]
    | undefined,
): number {
  if (raw == null) return 0;
  if (Array.isArray(raw)) return raw[0]?.count ?? 0;
  if ("count" in raw && typeof raw.count === "number") return raw.count;
  if ("messages" in raw && typeof raw.messages === "number") return raw.messages;
  return 0;
}

function summaryToDto(
  row: {
    id: string;
    organizationId: string;
    participantPhoneE164: string;
    contactId: string | null;
    receivingSendingPhoneNumberId: string | null;
    updatedAt: string | Date;
    createdAt: string | Date;
    contact: {
      firstName: string | null;
      lastName: string | null;
    } | null;
    messages: { body: string; direction: "INBOUND" | "OUTBOUND"; createdAt: string }[];
    _count?: { messages: number } | { count: number } | { count: number }[];
  },
): SmsConversationSummaryDto {
  const last = row.messages[0] ?? null;
  return {
    id: row.id,
    organizationId: row.organizationId,
    participantPhoneE164: row.participantPhoneE164,
    contactId: row.contactId,
    contactDisplay: contactDisplayName(row.contact),
    receivingSendingPhoneNumberId: row.receivingSendingPhoneNumberId,
    updatedAt: new Date(row.updatedAt).toISOString(),
    createdAt: new Date(row.createdAt).toISOString(),
    messageCount: inboxMessageCount(row._count),
    lastMessagePreview: last
      ? {
          body: last.body,
          direction: last.direction,
          createdAt: new Date(last.createdAt).toISOString(),
        }
      : null,
  };
}

export async function processTwilioInboundSms(
  params: Record<string, string>,
): Promise<{ status: number; twiml: string }> {
  const supabase = getSupabaseAdminClient();
  const messageSid = params.MessageSid?.trim();
  if (!messageSid) {
    logTwilioInboundWarn({
      event: TwilioInboundLogEvents.MESSAGE_SID_MISSING,
    });
    return { status: 400, twiml: EMPTY_SMS_TWIML };
  }

  const { data: existing } = await supabase
    .from("SmsConversationMessage")
    .select("id")
    .eq("twilioMessageSid", messageSid)
    .maybeSingle();
  if (existing) {
    logTwilioInboundWarn({
      event: TwilioInboundLogEvents.DUPLICATE_MESSAGE_SID,
      messageSid,
    });
    return { status: 200, twiml: EMPTY_SMS_TWIML };
  }

  const fromRaw = params.From ?? "";
  const toRaw = params.To ?? "";
  const body = params.Body ?? "";

  const participant = normalizeToE164(fromRaw);
  const toE164 = normalizeToE164(toRaw);
  if (!participant || !toE164) {
    logTwilioInboundWarn({
      event: TwilioInboundLogEvents.PHONE_NORMALIZATION_FAILED,
      messageSid,
      fromOk: Boolean(participant),
      toOk: Boolean(toE164),
    });
    return { status: 200, twiml: EMPTY_SMS_TWIML };
  }

  const { data: routesRaw } = await supabase
    .from("SendingPhoneNumber")
    .select("id,organizationId")
    .eq("e164", toE164);
  const routes = routesRaw ?? [];

  if (routes.length === 0) {
    logTwilioInboundWarn({
      event: TwilioInboundLogEvents.RECEIVER_ROUTE_MISSING,
      messageSid,
      toE164,
    });
    return { status: 200, twiml: EMPTY_SMS_TWIML };
  }

  if (routes.length > 1) {
    const organizationIds = routes.map((r) => r.organizationId);
    const sendingPhoneNumberIds = routes.map((r) => r.id);
    logTwilioInboundError({
      event: TwilioInboundLogEvents.ROUTE_AMBIGUOUS,
      messageSid,
      toE164,
      organizationIds,
      sendingPhoneNumberIds,
      count: routes.length,
      remediation:
        "Remove duplicate SendingPhoneNumber rows for the same e164; DB enforces @@unique([e164]) on new writes.",
    });
    // 503 Service Unavailable — Twilio retries; not 200 (which would drop the message silently).
    return { status: 503, twiml: EMPTY_SMS_TWIML };
  }

  const { id: receivingSendingPhoneNumberId, organizationId } = routes[0]!;

  const { data: contact } = await supabase
    .from("Contact")
    .select("id")
    .eq("organizationId", organizationId)
    .eq("phoneE164", participant)
    .is("deletedAt", null)
    .maybeSingle();

  try {
    const nowIso = new Date().toISOString();
    const { data: conv, error: convError } = await supabase
      .from("SmsConversation")
      .upsert(
        {
          organizationId,
          participantPhoneE164: participant,
          contactId: contact?.id ?? null,
          receivingSendingPhoneNumberId,
          updatedAt: nowIso,
        },
        { onConflict: "organizationId,participantPhoneE164" },
      )
      .select("id")
      .single();
    if (convError || !conv) {
      throw new Error(`failed_upsert_conversation:${convError?.message ?? "unknown"}`);
    }
    const { error: msgError } = await supabase.from("SmsConversationMessage").insert({
      conversationId: conv.id,
      direction: SmsMessageDirection.INBOUND,
      body,
      fromE164: participant,
      toE164,
      twilioMessageSid: messageSid,
    });
    if (msgError) throw new Error(`failed_insert_inbound_message:${msgError.message}`);
    await supabase.from("SmsConversation").update({ updatedAt: nowIso }).eq("id", conv.id);
    logTwilioInboundWarn({
      event: TwilioInboundLogEvents.PERSIST_OK,
      messageSid,
      organizationId,
      conversationId: conv.id,
      receivingSendingPhoneNumberId,
    });
  } catch (e) {
    if (
      typeof e === "object" &&
      e !== null &&
      "code" in e &&
      ((e as { code?: string }).code === "23505" ||
        (e as { code?: string }).code === "P2002")
    ) {
      logTwilioInboundWarn({
        event: TwilioInboundLogEvents.UNIQUE_CONSTRAINT_IDEMPOTENT,
        messageSid,
        dbCode: (e as { code?: string }).code ?? null,
      });
      return { status: 200, twiml: EMPTY_SMS_TWIML };
    }
    logTwilioInboundError({
      event: TwilioInboundLogEvents.PERSIST_FAILED,
      messageSid,
      organizationId,
      error: twilioInboundErrorSummary(e),
    });
    return { status: 500, twiml: EMPTY_SMS_TWIML };
  }

  return { status: 200, twiml: EMPTY_SMS_TWIML };
}

export async function listSmsConversations(
  organizationId: string,
  opts: { take: number; cursor?: string },
) {
  const supabase = getSupabaseAdminClient();
  const take = opts.take;
  let query = supabase
    .from("SmsConversation")
    .select(
      "id,organizationId,participantPhoneE164,contactId,receivingSendingPhoneNumberId,updatedAt,createdAt,contact:Contact(firstName,lastName),messages:SmsConversationMessage(body,direction,createdAt),_count:SmsConversationMessage(count)",
    )
    .eq("organizationId", organizationId)
    .order("updatedAt", { ascending: false })
    .limit(take + 1);
  if (opts.cursor) {
    query = query.lt("id", opts.cursor);
  }
  const { data: rows, error } = await query;
  if (error) {
    throw new Error(`Failed to list conversations: ${error.message}`);
  }

  let nextCursor: string | undefined;
  let items = rows;
  if (rows.length > take) {
    nextCursor = rows[take - 1]!.id;
    items = rows.slice(0, take);
  }

  return {
    conversations: items.map((r) => summaryToDto(r)),
    nextCursor,
  };
}

export async function getSmsConversationForOrg(
  organizationId: string,
  conversationId: string,
): Promise<SmsConversationDetailDto | null> {
  const supabase = getSupabaseAdminClient();
  const { data: row, error } = await supabase
    .from("SmsConversation")
    .select(
      "id,organizationId,participantPhoneE164,contactId,receivingSendingPhoneNumberId,updatedAt,createdAt,contact:Contact(firstName,lastName),messages:SmsConversationMessage(count)",
    )
    .eq("id", conversationId)
    .eq("organizationId", organizationId)
    .maybeSingle();
  if (error) {
    throw new Error(`Failed to load conversation: ${error.message}`);
  }
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    organizationId: row.organizationId,
    participantPhoneE164: row.participantPhoneE164,
    contactId: row.contactId,
    contactDisplay: contactDisplayName(row.contact),
    receivingSendingPhoneNumberId: row.receivingSendingPhoneNumberId,
    updatedAt: new Date(row.updatedAt).toISOString(),
    createdAt: new Date(row.createdAt).toISOString(),
    messageCount: Array.isArray(row.messages) ? row.messages.length : 0,
  };
}

export function messageToDto(m: {
  id: string;
  conversationId: string;
  direction: SmsMessageDirection;
  body: string;
  fromE164: string;
  toE164: string;
  twilioMessageSid: string | null;
  providerError: string | null;
  createdAt: string | Date;
}): SmsConversationMessageDto {
  return {
    id: m.id,
    conversationId: m.conversationId,
    direction: m.direction,
    body: m.body,
    fromE164: m.fromE164,
    toE164: m.toE164,
    twilioMessageSid: m.twilioMessageSid,
    providerError: m.providerError,
    createdAt: new Date(m.createdAt).toISOString(),
  };
}

/**
 * Most-recent-first pages: returns messages in chronological order for display.
 * Pass `beforeCreatedAt` (ISO) to load older messages than that timestamp.
 */
export async function listSmsConversationMessages(
  organizationId: string,
  conversationId: string,
  opts: { take: number; beforeCreatedAt?: string },
) {
  const supabase = getSupabaseAdminClient();
  const { data: conv } = await supabase
    .from("SmsConversation")
    .select("id")
    .eq("id", conversationId)
    .eq("organizationId", organizationId)
    .maybeSingle();
  if (!conv) {
    throw ApiError.notFound("Conversation not found");
  }

  const take = opts.take;
  let before: Date | undefined;
  if (opts.beforeCreatedAt?.trim()) {
    before = new Date(opts.beforeCreatedAt);
    if (Number.isNaN(before.getTime())) {
      throw ApiError.badRequest("Invalid beforeCreatedAt");
    }
  }

  let query = supabase
    .from("SmsConversationMessage")
    .select(
      "id,conversationId,direction,body,fromE164,toE164,twilioMessageSid,providerError,createdAt",
    )
    .eq("conversationId", conversationId)
    .order("createdAt", { ascending: false })
    .limit(take + 1);
  if (before) {
    query = query.lt("createdAt", before.toISOString());
  }
  const { data } = await query;
  const rows = data ?? [];

  let nextOlderCursor: string | undefined;
  let items = rows;
  if (rows.length > take) {
    nextOlderCursor = new Date(rows[take]!.createdAt).toISOString();
    items = rows.slice(0, take);
  }

  const chronological = [...items].reverse();
  return {
    messages: chronological.map(messageToDto),
    nextOlderCursor,
  };
}

export async function replyToSmsConversation(
  organizationId: string,
  conversationId: string,
  input: { body: string; sendingPhoneNumberId?: string | null },
) {
  const supabase = getSupabaseAdminClient();
  const { data: conv } = await supabase
    .from("SmsConversation")
    .select(
      "id,participantPhoneE164,receivingSendingPhoneNumberId,receivingSendingPhoneNumber:SendingPhoneNumber(e164)",
    )
    .eq("id", conversationId)
    .eq("organizationId", organizationId)
    .maybeSingle();
  if (!conv) {
    throw ApiError.notFound("Conversation not found");
  }

  const body = input.body.trim();
  if (!body) {
    throw ApiError.badRequest("Message body is required.");
  }

  const sendingId =
    input.sendingPhoneNumberId?.trim() ||
    conv.receivingSendingPhoneNumberId ||
    null;

  const fallbackFrom = conv.receivingSendingPhoneNumber?.e164 ?? "";

  try {
    const { messageSid, fromE164 } = await sendOrgOutboundSms(
      organizationId,
      {
        toE164: conv.participantPhoneE164,
        body,
        sendingPhoneNumberId: sendingId,
      },
    );

    const nowIso = new Date().toISOString();
    await supabase.from("SmsConversationMessage").insert({
      conversationId: conv.id,
      direction: SmsMessageDirection.OUTBOUND,
      body,
      fromE164: fromE164 || fallbackFrom,
      toE164: conv.participantPhoneE164,
      twilioMessageSid: messageSid,
    });
    await supabase.from("SmsConversation").update({ updatedAt: nowIso }).eq("id", conv.id);
  } catch (e) {
    const errText = formatOutboundSendFailure(e);
    const nowIso = new Date().toISOString();
    await supabase.from("SmsConversationMessage").insert({
      conversationId: conv.id,
      direction: SmsMessageDirection.OUTBOUND,
      body,
      fromE164: fallbackFrom || "?",
      toE164: conv.participantPhoneE164,
      providerError: errText,
    });
    await supabase.from("SmsConversation").update({ updatedAt: nowIso }).eq("id", conv.id);
    if (e instanceof ApiError) {
      throw e;
    }
    throw new ApiError(500, "INTERNAL_ERROR", errText);
  }
}

export async function getSmsConversationThread(
  organizationId: string,
  conversationId: string,
  opts: { take: number; beforeCreatedAt?: string },
) {
  const detail = await getSmsConversationForOrg(organizationId, conversationId);
  if (!detail) {
    return null;
  }
  const page = await listSmsConversationMessages(
    organizationId,
    conversationId,
    opts,
  );
  return { conversation: detail, ...page };
}
