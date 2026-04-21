import { z } from "zod";
import { segmentDefinitionSchema } from "./definition-schema";

export const createSegmentBodySchema = z.object({
  name: z.string().min(1).max(200),
  definition: segmentDefinitionSchema,
});

export const updateSegmentBodySchema = z.object({
  name: z.string().min(1).max(200).optional(),
  definition: segmentDefinitionSchema.optional(),
});
