import { z } from "zod";

/** Shared building blocks for org API `data` payloads (validated client-side). */

export const zContactListTagRef = z.object({
  id: z.string(),
  name: z.string(),
});

export const zContactDto = z.object({
  id: z.string(),
  organizationId: z.string(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  email: z.string().nullable(),
  phoneRaw: z.string().nullable(),
  phoneE164: z.string(),
  status: z.enum(["ACTIVE", "UNSUBSCRIBED"]),
  source: z.string().nullable(),
  notes: z.string().nullable(),
  archived: z.boolean(),
  deletedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  lists: z.array(zContactListTagRef),
  tags: z.array(zContactListTagRef),
});

export const zContactMutationResponse = z.object({
  contact: zContactDto,
});

export const zCampaignSummaryDto = z.object({
  id: z.string(),
  organizationId: z.string(),
  name: z.string().nullable(),
  body: z.string(),
  status: z.enum(["DRAFT", "SENDING", "SENT", "FAILED"]),
  sendingPhoneNumberId: z.string().nullable(),
  targetListIds: z.array(z.string()),
  targetTagIds: z.array(z.string()),
  targetSegmentId: z.string().nullable(),
  lastError: z.string().nullable(),
  launchedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  messageCount: z.number().optional(),
});

export const zCampaignTransitionDto = z.object({
  id: z.string(),
  fromStatus: z
    .enum(["DRAFT", "SENDING", "SENT", "FAILED"])
    .nullable(),
  toStatus: z.enum(["DRAFT", "SENDING", "SENT", "FAILED"]),
  reason: z.string().nullable(),
  createdAt: z.string(),
});

export const zCampaignDetailDto = zCampaignSummaryDto.extend({
  statusTransitions: z.array(zCampaignTransitionDto),
});

export const zCampaignMessageRowDto = z.object({
  id: z.string(),
  contactId: z.string(),
  status: z.enum(["PENDING", "SENT", "FAILED"]),
  twilioMessageSid: z.string().nullable(),
  error: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const zSmsConversationSummaryDto = z.object({
  id: z.string(),
  organizationId: z.string(),
  participantPhoneE164: z.string(),
  contactId: z.string().nullable(),
  contactDisplay: z.string().nullable(),
  receivingSendingPhoneNumberId: z.string().nullable(),
  updatedAt: z.string(),
  createdAt: z.string(),
  messageCount: z.number(),
  lastMessagePreview: z
    .object({
      body: z.string(),
      direction: z.enum(["INBOUND", "OUTBOUND"]),
      createdAt: z.string(),
    })
    .nullable(),
});

/** Detail payload (no lastMessagePreview). */
export const zSmsConversationDetailDto = z.object({
  id: z.string(),
  organizationId: z.string(),
  participantPhoneE164: z.string(),
  contactId: z.string().nullable(),
  contactDisplay: z.string().nullable(),
  receivingSendingPhoneNumberId: z.string().nullable(),
  updatedAt: z.string(),
  createdAt: z.string(),
  messageCount: z.number(),
});

export const zMessagingReadinessDto = z.object({
  ready: z.boolean(),
  reasons: z.array(z.string()),
});

export const zMessagingProfileDto = z.object({
  messagingServiceSid: z.string().nullable(),
});

export const zSendingPhoneNumberDto = z.object({
  id: z.string(),
  organizationId: z.string(),
  e164: z.string(),
  label: z.string().nullable(),
  twilioSid: z.string().nullable(),
  isDefault: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const zMessagingProfileResponse = z.object({
  profile: zMessagingProfileDto,
});

export const zPhoneNumbersListResponse = z.object({
  phoneNumbers: z.array(zSendingPhoneNumberDto),
});

export const zPhoneMutationResponse = z.object({
  phoneNumber: zSendingPhoneNumberDto,
});

export const zPaginatedContacts = z.object({
  contacts: z.array(zContactDto),
  nextCursor: z.string().optional().nullable(),
});

export const zPaginatedCampaigns = z.object({
  campaigns: z.array(zCampaignSummaryDto),
  nextCursor: z.string().optional(),
});

export const zPaginatedCampaignMessages = z.object({
  messages: z.array(zCampaignMessageRowDto),
  nextCursor: z.string().optional(),
});

export const zPaginatedConversations = z.object({
  conversations: z.array(zSmsConversationSummaryDto),
  nextCursor: z.string().optional(),
});

export const zPaginatedThreadMessages = z.object({
  messages: z.array(
    z.object({
      id: z.string(),
      conversationId: z.string(),
      direction: z.enum(["INBOUND", "OUTBOUND"]),
      body: z.string(),
      fromE164: z.string(),
      toE164: z.string(),
      twilioMessageSid: z.string().nullable(),
      providerError: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
  nextOlderCursor: z.string().optional(),
});

export const zPreviewRecipientCount = z.object({
  count: z.number(),
});

export const zCampaignSendJobDto = z.object({
  id: z.string(),
  organizationId: z.string(),
  campaignId: z.string(),
  status: z.enum([
    "PENDING",
    "RUNNING",
    "COMPLETED",
    "FAILED",
    "CANCELED",
  ]),
  attemptCount: z.number(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  lastError: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const zLaunchCampaignResponse = z.object({
  campaign: zCampaignDetailDto,
  idempotentReplay: z.boolean().optional(),
  sendJob: zCampaignSendJobDto.optional(),
});

export const zReconcileCampaignResponse = z.object({
  campaign: zCampaignDetailDto,
  reconcile: z.object({
    finalized: z.boolean(),
    reason: z.string(),
  }),
});

export const zConversationReplyResponse = z.object({
  conversation: zSmsConversationDetailDto,
});
