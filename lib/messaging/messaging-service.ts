import type { SendingPhoneNumber } from "@/app/generated/prisma/client";
import { ApiError } from "@/lib/api/errors";
import { normalizeToE164 } from "@/lib/contacts/phone";
import { prisma } from "@/lib/prisma";
import { evaluateMessagingReadiness } from "./messaging-readiness";
import { getTwilioRestClient } from "./twilio-client";

export function phoneToDto(row: SendingPhoneNumber) {
  return {
    id: row.id,
    organizationId: row.organizationId,
    e164: row.e164,
    label: row.label,
    twilioSid: row.twilioSid,
    isDefault: row.isDefault,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export type SendingPhoneNumberDto = ReturnType<typeof phoneToDto>;

export async function getMessagingProfile(organizationId: string) {
  const row = await prisma.organizationMessagingProfile.findUnique({
    where: { organizationId },
  });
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

  const row = await prisma.organizationMessagingProfile.upsert({
    where: { organizationId },
    create: {
      organizationId,
      messagingServiceSid: normalized,
    },
    update: {
      messagingServiceSid: normalized,
    },
  });

  return {
    messagingServiceSid: row.messagingServiceSid,
  };
}

export async function listSendingPhoneNumbers(organizationId: string) {
  const rows = await prisma.sendingPhoneNumber.findMany({
    where: { organizationId },
    orderBy: { createdAt: "asc" },
  });
  return rows.map(phoneToDto);
}

export async function getSendingPhoneNumber(
  organizationId: string,
  phoneNumberId: string,
): Promise<SendingPhoneNumberDto | null> {
  const row = await prisma.sendingPhoneNumber.findFirst({
    where: { id: phoneNumberId, organizationId },
  });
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

  const count = await prisma.sendingPhoneNumber.count({
    where: { organizationId },
  });
  const isDefault = count === 0 ? true : Boolean(input.isDefault);

  return prisma.$transaction(async (tx) => {
    if (isDefault) {
      await tx.sendingPhoneNumber.updateMany({
        where: { organizationId },
        data: { isDefault: false },
      });
    }
    const row = await tx.sendingPhoneNumber.create({
      data: {
        organizationId,
        e164,
        label: input.label?.trim() || null,
        twilioSid: input.twilioSid?.trim() || null,
        isDefault,
      },
    });
    return phoneToDto(row);
  });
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
  const existing = await prisma.sendingPhoneNumber.findFirst({
    where: { id: phoneNumberId, organizationId },
  });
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

  return prisma.$transaction(async (tx) => {
    if (input.isDefault === true) {
      await tx.sendingPhoneNumber.updateMany({
        where: { organizationId },
        data: { isDefault: false },
      });
    }

    await tx.sendingPhoneNumber.update({
      where: { id: phoneNumberId },
      data: {
        ...(input.e164Raw !== undefined ? { e164 } : {}),
        ...(input.label !== undefined
          ? { label: input.label?.trim() || null }
          : {}),
        ...(input.twilioSid !== undefined
          ? { twilioSid: input.twilioSid?.trim() || null }
          : {}),
        ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
      },
    });

    const defaultCount = await tx.sendingPhoneNumber.count({
      where: { organizationId, isDefault: true },
    });
    if (defaultCount === 0) {
      const first = await tx.sendingPhoneNumber.findFirst({
        where: { organizationId },
        orderBy: { createdAt: "asc" },
      });
      if (first) {
        await tx.sendingPhoneNumber.update({
          where: { id: first.id },
          data: { isDefault: true },
        });
      }
    }

    const row = await tx.sendingPhoneNumber.findUniqueOrThrow({
      where: { id: phoneNumberId },
    });
    return phoneToDto(row);
  });
}

export async function deleteSendingPhoneNumber(
  organizationId: string,
  phoneNumberId: string,
) {
  const existing = await prisma.sendingPhoneNumber.findFirst({
    where: { id: phoneNumberId, organizationId },
  });
  if (!existing) {
    throw ApiError.notFound("Phone number not found");
  }

  const wasDefault = existing.isDefault;

  await prisma.sendingPhoneNumber.delete({
    where: { id: phoneNumberId },
  });

  if (wasDefault) {
    const next = await prisma.sendingPhoneNumber.findFirst({
      where: { organizationId },
      orderBy: { createdAt: "asc" },
    });
    if (next) {
      await prisma.sendingPhoneNumber.update({
        where: { id: next.id },
        data: { isDefault: true },
      });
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

  const explicitPhone =
    input.sendingPhoneNumberId?.trim() != null &&
    input.sendingPhoneNumberId.trim() !== ""
      ? await prisma.sendingPhoneNumber.findFirst({
          where: {
            id: input.sendingPhoneNumberId.trim(),
            organizationId,
          },
        })
      : null;

  if (input.sendingPhoneNumberId?.trim() && !explicitPhone) {
    throw ApiError.notFound("Sending phone number not found");
  }

  const profile = await prisma.organizationMessagingProfile.findUnique({
    where: { organizationId },
  });
  const messagingServiceSid = profile?.messagingServiceSid?.trim();

  const defaultPhone = await prisma.sendingPhoneNumber.findFirst({
    where: { organizationId, isDefault: true },
  });

  const client = getTwilioRestClient();

  try {
    if (explicitPhone?.e164) {
      const msg = await client.messages.create({
        body: input.body,
        to,
        from: explicitPhone.e164,
      });
      const from = typeof msg.from === "string" ? msg.from : explicitPhone.e164;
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
      if (e.status >= 400 && e.status < 500) {
        throw ApiError.badRequest(msg);
      }
      throw new ApiError(502, "TWILIO_ERROR", msg);
    }
    throw e;
  }

  throw new ApiError(
    500,
    "INTERNAL_ERROR",
    "Messaging configuration is inconsistent",
  );
}
