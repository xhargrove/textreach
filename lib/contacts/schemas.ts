import { z } from "zod";
import { ContactStatus } from "@/lib/enums/canonical";

const contactStatusZ = z.enum([
  ContactStatus.ACTIVE,
  ContactStatus.UNSUBSCRIBED,
] as [ContactStatus, ContactStatus]);

export const createContactBodySchema = z
  .object({
    firstName: z.string().max(200).optional().nullable(),
    lastName: z.string().max(200).optional().nullable(),
    email: z.string().max(320).email().optional().nullable(),
    phone: z.string().min(3).max(32).optional(),
    phoneRaw: z.string().max(64).optional().nullable(),
    phoneE164: z.string().max(20).optional(),
    status: contactStatusZ.optional(),
    source: z.string().max(500).optional().nullable(),
    notes: z.string().max(10000).optional().nullable(),
  })
  .refine((b) => b.phone || b.phoneE164, {
    message: "Provide phone or phoneE164",
    path: ["phone"],
  });

export const updateContactBodySchema = z.object({
  firstName: z.string().max(200).optional().nullable(),
  lastName: z.string().max(200).optional().nullable(),
  email: z.string().max(320).email().optional().nullable(),
  phone: z.string().min(3).max(32).optional(),
  phoneRaw: z.string().max(64).optional().nullable(),
  phoneE164: z.string().max(20).optional(),
  status: contactStatusZ.optional(),
  source: z.string().max(500).optional().nullable(),
  notes: z.string().max(10000).optional().nullable(),
  archived: z.boolean().optional(),
});

export const assignListBodySchema = z.object({
  listId: z.string().min(1),
});

export const assignTagBodySchema = z.object({
  tagId: z.string().min(1),
});
