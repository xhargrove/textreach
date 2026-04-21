import { z } from "zod";

const idList = z.array(z.string().min(1).max(64)).max(50);

export const createCampaignBodySchema = z.object({
  name: z.string().max(200).optional().nullable(),
  body: z.string().min(1).max(1600),
  sendingPhoneNumberId: z.string().min(1).max(64).optional().nullable(),
  targetListIds: idList.optional().default([]),
  targetTagIds: idList.optional().default([]),
  targetSegmentId: z.string().min(1).max(64).optional().nullable(),
});

export const updateCampaignBodySchema = z.object({
  name: z.string().max(200).optional().nullable(),
  body: z.string().min(1).max(1600).optional(),
  sendingPhoneNumberId: z.string().min(1).max(64).optional().nullable(),
  targetListIds: idList.optional(),
  targetTagIds: idList.optional(),
  targetSegmentId: z.string().min(1).max(64).optional().nullable(),
});

/** Audience-only payload; matches resolve + launch targeting. */
export const previewRecipientsBodySchema = z.object({
  targetListIds: idList.optional().default([]),
  targetTagIds: idList.optional().default([]),
  targetSegmentId: z.string().min(1).max(64).optional().nullable(),
});
