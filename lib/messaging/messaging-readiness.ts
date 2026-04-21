import { prisma } from "@/lib/prisma";
import { tryTwilioEnv, twilioEnvIssues } from "./twilio-env";

export type MessagingReadiness = {
  ready: boolean;
  reasons: string[];
};

export type MessagingReadinessOptions = {
  /** When set, Twilio can send using this org-owned number without default/MG. */
  sendingPhoneNumberId?: string | null;
};

/**
 * Deterministic checks for whether this organization can send SMS with the current env + DB config.
 */
export async function evaluateMessagingReadiness(
  organizationId: string,
  opts?: MessagingReadinessOptions,
): Promise<MessagingReadiness> {
  const reasons: string[] = [];
  reasons.push(...twilioEnvIssues());

  let hasSender = false;

  if (opts?.sendingPhoneNumberId?.trim()) {
    const explicit = await prisma.sendingPhoneNumber.findFirst({
      where: {
        id: opts.sendingPhoneNumberId.trim(),
        organizationId,
      },
      select: { e164: true },
    });
    hasSender = Boolean(explicit?.e164?.trim());
    if (!hasSender) {
      reasons.push(
        "The selected sending phone number was not found for this organization.",
      );
    }
  } else {
    const profile = await prisma.organizationMessagingProfile.findUnique({
      where: { organizationId },
    });
    const messagingServiceSid = profile?.messagingServiceSid?.trim() ?? null;

    const defaultPhone = await prisma.sendingPhoneNumber.findFirst({
      where: { organizationId, isDefault: true },
    });

    hasSender =
      Boolean(messagingServiceSid) || Boolean(defaultPhone?.e164?.trim());

    if (!hasSender) {
      reasons.push(
        "Set a default sending phone number or an organization Messaging Service SID (MG…), or choose a sending phone for this send.",
      );
    }
  }

  const envOk = tryTwilioEnv() !== null;
  const ready = envOk && hasSender;

  return { ready, reasons };
}
