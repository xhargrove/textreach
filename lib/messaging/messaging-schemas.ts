import { z } from "zod";

const messagingServiceSidSchema = z
  .string()
  .trim()
  .regex(/^MG[0-9a-f]{32}$/i, "Must be a Twilio Messaging Service SID (MG…)");

const twilioPhoneSidSchema = z
  .string()
  .trim()
  .regex(/^PN[0-9a-f]{32}$/i, "Must be a Twilio phone number SID (PN…)");

export const updateMessagingProfileBodySchema = z.object({
  messagingServiceSid: z
    .union([messagingServiceSidSchema, z.null(), z.literal("")])
    .optional(),
});

const optionalTwilioPhoneSid = z.preprocess(
  (val) => (val === "" ? null : val),
  z.union([twilioPhoneSidSchema, z.null()]).optional(),
);

export const createSendingPhoneBodySchema = z.object({
  e164: z.string().min(3).max(32),
  label: z.string().max(200).optional().nullable(),
  twilioSid: optionalTwilioPhoneSid,
  isDefault: z.boolean().optional(),
});

export const updateSendingPhoneBodySchema = z.object({
  e164: z.string().min(3).max(32).optional(),
  label: z.string().max(200).optional().nullable(),
  twilioSid: optionalTwilioPhoneSid,
  isDefault: z.boolean().optional(),
});

export const sendOutboundMessageBodySchema = z.object({
  toE164: z.string().min(5).max(24),
  body: z.string().min(1).max(1600),
  sendingPhoneNumberId: z.string().min(1).max(64).optional().nullable(),
});
