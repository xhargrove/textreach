import type { SmsMessageDirection } from "@/app/generated/prisma/enums";

export type SmsConversationSummaryDto = {
  id: string;
  organizationId: string;
  participantPhoneE164: string;
  contactId: string | null;
  contactDisplay: string | null;
  receivingSendingPhoneNumberId: string | null;
  updatedAt: string;
  createdAt: string;
  messageCount: number;
  lastMessagePreview: {
    body: string;
    direction: SmsMessageDirection;
    createdAt: string;
  } | null;
};

export type SmsConversationMessageDto = {
  id: string;
  conversationId: string;
  direction: SmsMessageDirection;
  body: string;
  fromE164: string;
  toE164: string;
  twilioMessageSid: string | null;
  providerError: string | null;
  createdAt: string;
};

export type SmsConversationDetailDto = Omit<
  SmsConversationSummaryDto,
  "lastMessagePreview" | "messageCount"
> & {
  messageCount: number;
};
