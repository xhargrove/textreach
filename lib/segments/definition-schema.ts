import { z } from "zod";

const isoDateString = z.string().datetime({ offset: true });

export const segmentClauseSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("tagNameContains"),
    value: z.string().min(1).max(200),
  }),
  z.object({
    type: z.literal("hasTagId"),
    tagId: z.string().min(1).max(64),
  }),
  z.object({
    type: z.literal("inListId"),
    listId: z.string().min(1).max(64),
  }),
  z.object({
    type: z.literal("contactStatus"),
    status: z.enum(["ACTIVE", "UNSUBSCRIBED"]),
  }),
  z.object({
    type: z.literal("subscribed"),
    /** true = ACTIVE (reachable), false = UNSUBSCRIBED */
    value: z.boolean(),
  }),
  z
    .object({
      type: z.literal("createdAt"),
      gte: isoDateString.optional(),
      lte: isoDateString.optional(),
    })
    .refine((c) => c.gte != null || c.lte != null, {
      message: "createdAt clause needs gte and/or lte",
    }),
]);

export const segmentDefinitionSchema = z
  .object({
    version: z.literal(1),
    clauses: z.array(segmentClauseSchema).max(32),
  })
  .superRefine((def, ctx) => {
    let hasStatus = false;
    let statusVal: string | null = null;
    let hasSubscribed = false;
    let subVal: boolean | null = null;

    for (const c of def.clauses) {
      if (c.type === "contactStatus") {
        hasStatus = true;
        statusVal = c.status;
      }
      if (c.type === "subscribed") {
        hasSubscribed = true;
        subVal = c.value;
      }
    }

    if (hasStatus && hasSubscribed) {
      const implied = subVal === true ? "ACTIVE" : "UNSUBSCRIBED";
      if (statusVal !== implied) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "contactStatus and subscribed clauses conflict; use only one or align ACTIVE/subscribed true and UNSUBSCRIBED/subscribed false",
        });
      }
    }
  });

export type SegmentDefinitionV1 = z.infer<typeof segmentDefinitionSchema>;
export type SegmentClause = z.infer<typeof segmentClauseSchema>;
