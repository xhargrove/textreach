/**
 * Runtime enum values aligned with Postgres types in `supabase/sql/textreach_public_schema.sql`
 * and `prisma/schema.prisma`. Use these in application code instead of Prisma-generated enum
 * imports so runtime behavior tracks the database contract directly.
 */

export const MembershipRole = {
  OWNER: "OWNER",
  ADMIN: "ADMIN",
  MEMBER: "MEMBER",
} as const;
export type MembershipRole = (typeof MembershipRole)[keyof typeof MembershipRole];

export const ContactStatus = {
  ACTIVE: "ACTIVE",
  UNSUBSCRIBED: "UNSUBSCRIBED",
} as const;
export type ContactStatus = (typeof ContactStatus)[keyof typeof ContactStatus];

export const CampaignStatus = {
  DRAFT: "DRAFT",
  SENDING: "SENDING",
  SENT: "SENT",
  FAILED: "FAILED",
} as const;
export type CampaignStatus = (typeof CampaignStatus)[keyof typeof CampaignStatus];

export const CampaignMessageStatus = {
  PENDING: "PENDING",
  SENT: "SENT",
  FAILED: "FAILED",
} as const;
export type CampaignMessageStatus =
  (typeof CampaignMessageStatus)[keyof typeof CampaignMessageStatus];

export const CampaignSendJobStatus = {
  PENDING: "PENDING",
  RUNNING: "RUNNING",
  COMPLETED: "COMPLETED",
  FAILED: "FAILED",
  CANCELED: "CANCELED",
} as const;
export type CampaignSendJobStatus =
  (typeof CampaignSendJobStatus)[keyof typeof CampaignSendJobStatus];

export const SmsMessageDirection = {
  INBOUND: "INBOUND",
  OUTBOUND: "OUTBOUND",
} as const;
export type SmsMessageDirection =
  (typeof SmsMessageDirection)[keyof typeof SmsMessageDirection];
