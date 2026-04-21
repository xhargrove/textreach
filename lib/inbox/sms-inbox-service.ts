import { SmsMessageDirection } from "@/app/generated/prisma/enums";
import { Prisma } from "@/app/generated/prisma/client";
import { ApiError } from "@/lib/api/errors";
import { normalizeToE164 } from "@/lib/contacts/phone";
import { formatOutboundSendFailure } from "@/lib/campaigns/campaign-launch-execution";
import { sendOrgOutboundSms } from "@/lib/messaging/messaging-service";
import { prisma } from "@/lib/prisma";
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

function summaryToDto(
  row: {
    id: string;
    organizationId: string;
    participantPhoneE164: string;
    contactId: string | null;
    receivingSendingPhoneNumberId: string | null;
    updatedAt: Date;
    createdAt: Date;
    contact: {
      firstName: string | null;
      lastName: string | null;
    } | null;
    messages: { body: string; direction: SmsMessageDirection; createdAt: Date }[];
    _count: { messages: number };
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
    updatedAt: row.updatedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    messageCount: row._count.messages,
    lastMessagePreview: last
      ? {
          body: last.body,
          direction: last.direction,
          createdAt: last.createdAt.toISOString(),
        }
      : null,
  };
}

export async function processTwilioInboundSms(
  params: Record<string, string>,
): Promise<{ status: number; twiml: string }> {
  const messageSid = params.MessageSid?.trim();
  if (!messageSid) {
    return { status: 400, twiml: EMPTY_SMS_TWIML };
  }

  const existing = await prisma.smsConversationMessage.findUnique({
    where: { twilioMessageSid: messageSid },
    select: { id: true },
  });
  if (existing) {
    return { status: 200, twiml: EMPTY_SMS_TWIML };
  }

  const fromRaw = params.From ?? "";
  const toRaw = params.To ?? "";
  const body = params.Body ?? "";

  const participant = normalizeToE164(fromRaw);
  const toE164 = normalizeToE164(toRaw);
  if (!participant || !toE164) {
    console.warn("[twilio inbound] invalid From/To", { fromRaw, toRaw });
    return { status: 200, twiml: EMPTY_SMS_TWIML };
  }

  const routes = await prisma.sendingPhoneNumber.findMany({
    where: { e164: toE164 },
    select: { id: true, organizationId: true },
  });

  if (routes.length === 0) {
    console.warn("[twilio inbound] no org for To", { toE164 });
    return { status: 200, twiml: EMPTY_SMS_TWIML };
  }

  if (routes.length > 1) {
    console.error(
      "[twilio inbound] multiple organizations share the same To number; refusing to route",
      { toE164, count: routes.length },
    );
    return { status: 200, twiml: EMPTY_SMS_TWIML };
  }

  const { id: receivingSendingPhoneNumberId, organizationId } = routes[0]!;

  const contact = await prisma.contact.findFirst({
    where: {
      organizationId,
      phoneE164: participant,
      deletedAt: null,
    },
    select: { id: true },
  });

  try {
    await prisma.$transaction(async (tx) => {
      const conv = await tx.smsConversation.upsert({
        where: {
          organizationId_participantPhoneE164: {
            organizationId,
            participantPhoneE164: participant,
          },
        },
        create: {
          organizationId,
          participantPhoneE164: participant,
          contactId: contact?.id ?? null,
          receivingSendingPhoneNumberId,
        },
        update: {
          updatedAt: new Date(),
          ...(contact?.id ? { contactId: contact.id } : {}),
        },
      });

      await tx.smsConversationMessage.create({
        data: {
          conversationId: conv.id,
          direction: SmsMessageDirection.INBOUND,
          body,
          fromE164: participant,
          toE164,
          twilioMessageSid: messageSid,
        },
      });

      await tx.smsConversation.update({
        where: { id: conv.id },
        data: { updatedAt: new Date() },
      });
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { status: 200, twiml: EMPTY_SMS_TWIML };
    }
    console.error("[twilio inbound] persist failed", e);
    return { status: 500, twiml: EMPTY_SMS_TWIML };
  }

  return { status: 200, twiml: EMPTY_SMS_TWIML };
}

const listInclude = {
  contact: { select: { firstName: true, lastName: true } },
  messages: {
    orderBy: { createdAt: "desc" as const },
    take: 1,
    select: { body: true, direction: true, createdAt: true },
  },
  _count: { select: { messages: true } },
};

export async function listSmsConversations(
  organizationId: string,
  opts: { take: number; cursor?: string },
) {
  const take = opts.take;
  const rows = await prisma.smsConversation.findMany({
    where: { organizationId },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: take + 1,
    ...(opts.cursor
      ? {
          skip: 1,
          cursor: { id: opts.cursor },
        }
      : {}),
    include: listInclude,
  });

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
  const row = await prisma.smsConversation.findFirst({
    where: { id: conversationId, organizationId },
    include: {
      contact: { select: { firstName: true, lastName: true } },
      _count: { select: { messages: true } },
    },
  });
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
    updatedAt: row.updatedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    messageCount: row._count.messages,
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
  createdAt: Date;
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
    createdAt: m.createdAt.toISOString(),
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
  const conv = await prisma.smsConversation.findFirst({
    where: { id: conversationId, organizationId },
    select: { id: true },
  });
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

  const rows = await prisma.smsConversationMessage.findMany({
    where: {
      conversationId,
      ...(before ? { createdAt: { lt: before } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: take + 1,
  });

  let nextOlderCursor: string | undefined;
  let items = rows;
  if (rows.length > take) {
    nextOlderCursor = rows[take]!.createdAt.toISOString();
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
  const conv = await prisma.smsConversation.findFirst({
    where: { id: conversationId, organizationId },
    include: {
      receivingSendingPhoneNumber: { select: { e164: true } },
    },
  });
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

    await prisma.$transaction(async (tx) => {
      await tx.smsConversationMessage.create({
        data: {
          conversationId: conv.id,
          direction: SmsMessageDirection.OUTBOUND,
          body,
          fromE164: fromE164 || fallbackFrom,
          toE164: conv.participantPhoneE164,
          twilioMessageSid: messageSid,
        },
      });
      await tx.smsConversation.update({
        where: { id: conv.id },
        data: { updatedAt: new Date() },
      });
    });
  } catch (e) {
    const errText = formatOutboundSendFailure(e);
    await prisma.smsConversationMessage.create({
      data: {
        conversationId: conv.id,
        direction: SmsMessageDirection.OUTBOUND,
        body,
        fromE164: fallbackFrom || "?",
        toE164: conv.participantPhoneE164,
        providerError: errText,
      },
    });
    await prisma.smsConversation.update({
      where: { id: conv.id },
      data: { updatedAt: new Date() },
    });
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
