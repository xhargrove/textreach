/** JSON shapes returned by org campaign APIs (dashboard + clients). */

export type CampaignStatusDto = "DRAFT" | "SENDING" | "SENT" | "FAILED";

export type CampaignTransitionDto = {
  id: string;
  fromStatus: CampaignStatusDto | null;
  toStatus: CampaignStatusDto;
  reason: string | null;
  createdAt: string;
};

export type CampaignSummaryDto = {
  id: string;
  organizationId: string;
  name: string | null;
  body: string;
  status: CampaignStatusDto;
  sendingPhoneNumberId: string | null;
  targetListIds: string[];
  targetTagIds: string[];
  targetSegmentId: string | null;
  lastError: string | null;
  launchedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  messageCount?: number;
};

export type CampaignDetailDto = CampaignSummaryDto & {
  statusTransitions: CampaignTransitionDto[];
};

export type CampaignMessageRowDto = {
  id: string;
  contactId: string;
  status: "PENDING" | "SENT" | "FAILED";
  twilioMessageSid: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
};
