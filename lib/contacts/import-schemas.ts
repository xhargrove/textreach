import { z } from "zod";

/** Column names from the uploaded CSV header row. */
export const csvMappingSchema = z.object({
  phone: z.string().min(1),
  firstName: z.string().nullable().optional(),
  lastName: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  source: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  status: z.string().nullable().optional(),
});

export type CsvContactMapping = z.infer<typeof csvMappingSchema>;
