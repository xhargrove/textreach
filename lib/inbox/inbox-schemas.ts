import { z } from "zod";

export const replySmsConversationBodySchema = z.object({
  body: z.string().min(1).max(1600),
  sendingPhoneNumberId: z.string().min(1).max(64).optional().nullable(),
});
