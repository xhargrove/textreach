/**
 * Supabase `Database` shape for `@supabase/supabase-js` clients.
 *
 * ## Source of truth (see `docs/SCHEMA_SYNC.md`)
 * - **Postgres DDL:** `supabase/sql/textreach_public_schema.sql` must match what is deployed (including indexes Prisma cannot model).
 * - **Migration history:** `prisma/migrations/*.sql` — apply with `prisma migrate deploy` when using Prisma against the same database.
 * - **ORM model:** `prisma/schema.prisma` — keep consistent with the DDL above.
 *
 * PostgREST returns timestamps as ISO strings. Prefer regenerating from Supabase CLI when linked:
 *   `supabase gen types typescript --project-id …`
 * Otherwise update this file by hand when the SQL snapshot changes.
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type MembershipRole = "OWNER" | "ADMIN" | "MEMBER";
type ContactStatus = "ACTIVE" | "UNSUBSCRIBED";
type CampaignStatus = "DRAFT" | "SENDING" | "SENT" | "FAILED";
type CampaignMessageStatus = "PENDING" | "SENT" | "FAILED";
type CampaignSendJobStatus =
  | "PENDING"
  | "RUNNING"
  | "COMPLETED"
  | "FAILED"
  | "CANCELED";
type SmsMessageDirection = "INBOUND" | "OUTBOUND";

export type Database = {
  public: {
    Tables: {
      User: {
        Row: {
          id: string;
          supabaseAuthUserId: string | null;
          email: string | null;
          passwordHash: string | null;
          name: string | null;
          createdAt: string;
          updatedAt: string;
        };
        Insert: {
          id: string;
          supabaseAuthUserId?: string | null;
          email?: string | null;
          passwordHash?: string | null;
          name?: string | null;
          createdAt: string;
          updatedAt: string;
        };
        Update: {
          id?: string;
          supabaseAuthUserId?: string | null;
          email?: string | null;
          passwordHash?: string | null;
          name?: string | null;
          createdAt?: string;
          updatedAt?: string;
        };
        Relationships: [];
      };
      Organization: {
        Row: {
          id: string;
          name: string;
          slug: string;
          createdAt: string;
          updatedAt: string;
        };
        Insert: {
          id: string;
          name: string;
          slug: string;
          createdAt: string;
          updatedAt: string;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          createdAt?: string;
          updatedAt?: string;
        };
        Relationships: [];
      };
      Membership: {
        Row: {
          id: string;
          userId: string;
          organizationId: string;
          role: MembershipRole;
          createdAt: string;
          updatedAt: string;
        };
        Insert: {
          id: string;
          userId: string;
          organizationId: string;
          role?: MembershipRole;
          createdAt: string;
          updatedAt: string;
        };
        Update: {
          id?: string;
          userId?: string;
          organizationId?: string;
          role?: MembershipRole;
          createdAt?: string;
          updatedAt?: string;
        };
        Relationships: [];
      };
      Contact: {
        Row: {
          id: string;
          organizationId: string;
          firstName: string | null;
          lastName: string | null;
          email: string | null;
          phoneRaw: string | null;
          phoneE164: string;
          status: ContactStatus;
          source: string | null;
          notes: string | null;
          deletedAt: string | null;
          createdAt: string;
          updatedAt: string;
        };
        Insert: {
          id?: string;
          organizationId: string;
          firstName?: string | null;
          lastName?: string | null;
          email?: string | null;
          phoneRaw?: string | null;
          phoneE164: string;
          status?: ContactStatus;
          source?: string | null;
          notes?: string | null;
          deletedAt?: string | null;
          createdAt?: string;
          updatedAt?: string;
        };
        Update: {
          id?: string;
          organizationId?: string;
          firstName?: string | null;
          lastName?: string | null;
          email?: string | null;
          phoneRaw?: string | null;
          phoneE164?: string;
          status?: ContactStatus;
          source?: string | null;
          notes?: string | null;
          deletedAt?: string | null;
          createdAt?: string;
          updatedAt?: string;
        };
        Relationships: [
          {
            foreignKeyName: "Contact_organizationId_fkey";
            columns: ["organizationId"];
            referencedRelation: "Organization";
            referencedColumns: ["id"];
          },
        ];
      };
      List: {
        Row: {
          id: string;
          organizationId: string;
          name: string;
          createdAt: string;
          updatedAt: string;
        };
        Insert: {
          id: string;
          organizationId: string;
          name: string;
          createdAt: string;
          updatedAt: string;
        };
        Update: {
          id?: string;
          organizationId?: string;
          name?: string;
          createdAt?: string;
          updatedAt?: string;
        };
        Relationships: [];
      };
      Tag: {
        Row: {
          id: string;
          organizationId: string;
          name: string;
          createdAt: string;
          updatedAt: string;
        };
        Insert: {
          id: string;
          organizationId: string;
          name: string;
          createdAt: string;
          updatedAt: string;
        };
        Update: {
          id?: string;
          organizationId?: string;
          name?: string;
          createdAt?: string;
          updatedAt?: string;
        };
        Relationships: [];
      };
      ContactOnList: {
        Row: {
          contactId: string;
          listId: string;
          createdAt: string;
        };
        Insert: {
          contactId: string;
          listId: string;
          createdAt?: string;
        };
        Update: {
          contactId?: string;
          listId?: string;
          createdAt?: string;
        };
        Relationships: [];
      };
      ContactOnTag: {
        Row: {
          contactId: string;
          tagId: string;
          createdAt: string;
        };
        Insert: {
          contactId: string;
          tagId: string;
          createdAt?: string;
        };
        Update: {
          contactId?: string;
          tagId?: string;
          createdAt?: string;
        };
        Relationships: [];
      };
      OrganizationMessagingProfile: {
        Row: {
          id: string;
          organizationId: string;
          messagingServiceSid: string | null;
          createdAt: string;
          updatedAt: string;
        };
        Insert: {
          id?: string;
          organizationId: string;
          messagingServiceSid?: string | null;
          createdAt?: string;
          updatedAt?: string;
        };
        Update: {
          id?: string;
          organizationId?: string;
          messagingServiceSid?: string | null;
          createdAt?: string;
          updatedAt?: string;
        };
        Relationships: [
          {
            foreignKeyName: "OrganizationMessagingProfile_organizationId_fkey";
            columns: ["organizationId"];
            referencedRelation: "Organization";
            referencedColumns: ["id"];
          },
        ];
      };
      SendingPhoneNumber: {
        Row: {
          id: string;
          organizationId: string;
          e164: string;
          label: string | null;
          twilioSid: string | null;
          isDefault: boolean;
          createdAt: string;
          updatedAt: string;
        };
        Insert: {
          id?: string;
          organizationId: string;
          e164: string;
          label?: string | null;
          twilioSid?: string | null;
          isDefault?: boolean;
          createdAt?: string;
          updatedAt?: string;
        };
        Update: {
          id?: string;
          organizationId?: string;
          e164?: string;
          label?: string | null;
          twilioSid?: string | null;
          isDefault?: boolean;
          createdAt?: string;
          updatedAt?: string;
        };
        Relationships: [
          {
            foreignKeyName: "SendingPhoneNumber_organizationId_fkey";
            columns: ["organizationId"];
            referencedRelation: "Organization";
            referencedColumns: ["id"];
          },
        ];
      };
      SmsConversation: {
        Row: {
          id: string;
          organizationId: string;
          participantPhoneE164: string;
          contactId: string | null;
          receivingSendingPhoneNumberId: string | null;
          createdAt: string;
          updatedAt: string;
        };
        Insert: {
          id?: string;
          organizationId: string;
          participantPhoneE164: string;
          contactId?: string | null;
          receivingSendingPhoneNumberId?: string | null;
          createdAt?: string;
          updatedAt?: string;
        };
        Update: {
          id?: string;
          organizationId?: string;
          participantPhoneE164?: string;
          contactId?: string | null;
          receivingSendingPhoneNumberId?: string | null;
          createdAt?: string;
          updatedAt?: string;
        };
        Relationships: [
          {
            foreignKeyName: "SmsConversation_organizationId_fkey";
            columns: ["organizationId"];
            referencedRelation: "Organization";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "SmsConversation_contactId_fkey";
            columns: ["contactId"];
            referencedRelation: "Contact";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "SmsConversation_receivingSendingPhoneNumberId_fkey";
            columns: ["receivingSendingPhoneNumberId"];
            referencedRelation: "SendingPhoneNumber";
            referencedColumns: ["id"];
          },
        ];
      };
      SmsConversationMessage: {
        Row: {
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
        Insert: {
          id?: string;
          conversationId: string;
          direction: SmsMessageDirection;
          body: string;
          fromE164: string;
          toE164: string;
          twilioMessageSid?: string | null;
          providerError?: string | null;
          createdAt?: string;
        };
        Update: {
          id?: string;
          conversationId?: string;
          direction?: SmsMessageDirection;
          body?: string;
          fromE164?: string;
          toE164?: string;
          twilioMessageSid?: string | null;
          providerError?: string | null;
          createdAt?: string;
        };
        Relationships: [
          {
            foreignKeyName: "SmsConversationMessage_conversationId_fkey";
            columns: ["conversationId"];
            referencedRelation: "SmsConversation";
            referencedColumns: ["id"];
          },
        ];
      };
      Campaign: {
        Row: {
          id: string;
          organizationId: string;
          name: string | null;
          body: string;
          status: CampaignStatus;
          sendingPhoneNumberId: string | null;
          targetListIds: string[];
          targetTagIds: string[];
          targetSegmentId: string | null;
          lastError: string | null;
          launchedAt: string | null;
          completedAt: string | null;
          createdAt: string;
          updatedAt: string;
        };
        Insert: {
          id?: string;
          organizationId: string;
          name?: string | null;
          body: string;
          status?: CampaignStatus;
          sendingPhoneNumberId?: string | null;
          targetListIds?: string[];
          targetTagIds?: string[];
          targetSegmentId?: string | null;
          lastError?: string | null;
          launchedAt?: string | null;
          completedAt?: string | null;
          createdAt?: string;
          updatedAt?: string;
        };
        Update: {
          id?: string;
          organizationId?: string;
          name?: string | null;
          body?: string;
          status?: CampaignStatus;
          sendingPhoneNumberId?: string | null;
          targetListIds?: string[];
          targetTagIds?: string[];
          targetSegmentId?: string | null;
          lastError?: string | null;
          launchedAt?: string | null;
          completedAt?: string | null;
          createdAt?: string;
          updatedAt?: string;
        };
        Relationships: [
          {
            foreignKeyName: "Campaign_organizationId_fkey";
            columns: ["organizationId"];
            referencedRelation: "Organization";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "Campaign_sendingPhoneNumberId_fkey";
            columns: ["sendingPhoneNumberId"];
            referencedRelation: "SendingPhoneNumber";
            referencedColumns: ["id"];
          },
        ];
      };
      CampaignSendJob: {
        Row: {
          id: string;
          organizationId: string;
          campaignId: string;
          status: CampaignSendJobStatus;
          attemptCount: number;
          startedAt: string | null;
          finishedAt: string | null;
          lastError: string | null;
          createdAt: string;
          updatedAt: string;
        };
        Insert: {
          id?: string;
          organizationId: string;
          campaignId: string;
          status?: CampaignSendJobStatus;
          attemptCount?: number;
          startedAt?: string | null;
          finishedAt?: string | null;
          lastError?: string | null;
          createdAt?: string;
          updatedAt?: string;
        };
        Update: {
          id?: string;
          organizationId?: string;
          campaignId?: string;
          status?: CampaignSendJobStatus;
          attemptCount?: number;
          startedAt?: string | null;
          finishedAt?: string | null;
          lastError?: string | null;
          createdAt?: string;
          updatedAt?: string;
        };
        Relationships: [
          {
            foreignKeyName: "CampaignSendJob_organizationId_fkey";
            columns: ["organizationId"];
            referencedRelation: "Organization";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "CampaignSendJob_campaignId_fkey";
            columns: ["campaignId"];
            referencedRelation: "Campaign";
            referencedColumns: ["id"];
          },
        ];
      };
      CampaignStatusTransition: {
        Row: {
          id: string;
          campaignId: string;
          fromStatus: CampaignStatus | null;
          toStatus: CampaignStatus;
          reason: string | null;
          createdAt: string;
        };
        Insert: {
          id?: string;
          campaignId: string;
          fromStatus?: CampaignStatus | null;
          toStatus: CampaignStatus;
          reason?: string | null;
          createdAt?: string;
        };
        Update: {
          id?: string;
          campaignId?: string;
          fromStatus?: CampaignStatus | null;
          toStatus?: CampaignStatus;
          reason?: string | null;
          createdAt?: string;
        };
        Relationships: [
          {
            foreignKeyName: "CampaignStatusTransition_campaignId_fkey";
            columns: ["campaignId"];
            referencedRelation: "Campaign";
            referencedColumns: ["id"];
          },
        ];
      };
      CampaignMessage: {
        Row: {
          id: string;
          campaignId: string;
          contactId: string;
          status: CampaignMessageStatus;
          twilioMessageSid: string | null;
          error: string | null;
          createdAt: string;
          updatedAt: string;
        };
        Insert: {
          id?: string;
          campaignId: string;
          contactId: string;
          status?: CampaignMessageStatus;
          twilioMessageSid?: string | null;
          error?: string | null;
          createdAt?: string;
          updatedAt?: string;
        };
        Update: {
          id?: string;
          campaignId?: string;
          contactId?: string;
          status?: CampaignMessageStatus;
          twilioMessageSid?: string | null;
          error?: string | null;
          createdAt?: string;
          updatedAt?: string;
        };
        Relationships: [
          {
            foreignKeyName: "CampaignMessage_campaignId_fkey";
            columns: ["campaignId"];
            referencedRelation: "Campaign";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "CampaignMessage_contactId_fkey";
            columns: ["contactId"];
            referencedRelation: "Contact";
            referencedColumns: ["id"];
          },
        ];
      };
      Segment: {
        Row: {
          id: string;
          organizationId: string;
          name: string;
          definition: Json;
          createdAt: string;
          updatedAt: string;
        };
        Insert: {
          id?: string;
          organizationId: string;
          name: string;
          definition: Json;
          createdAt?: string;
          updatedAt?: string;
        };
        Update: {
          id?: string;
          organizationId?: string;
          name?: string;
          definition?: Json;
          createdAt?: string;
          updatedAt?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      MembershipRole: MembershipRole;
      ContactStatus: ContactStatus;
      CampaignStatus: CampaignStatus;
      CampaignMessageStatus: CampaignMessageStatus;
      CampaignSendJobStatus: CampaignSendJobStatus;
      SmsMessageDirection: SmsMessageDirection;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
