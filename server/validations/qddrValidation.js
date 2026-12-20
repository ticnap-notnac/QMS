import { z } from 'zod'

export const createQddrSchema = z.object({
  body: z.object({
    material_description: z.string().min(1, 'Material description is required'),
    reason_of_discrepancy: z.string().min(1, 'Reason of discrepancy is required'),
    evidence_urls: z.array(z.string()).optional().nullable(),
  }).passthrough()
})

export const updateQddrSchema = z.object({
  body: z.object({
    material_description: z.string().optional().nullable(),
    reason_of_discrepancy: z.string().optional().nullable(),
    corrective_action: z.string().optional().nullable(),
    preventive_action: z.string().optional().nullable(),
    approved_by: z.union([z.string(), z.number()]).optional().nullable(),
    noted_by: z.union([z.string(), z.number()]).optional().nullable(),
    leader: z.union([z.string(), z.number()]).optional().nullable(),
    status: z.string()
      .transform((val) => val.trim().toLowerCase())
      .refine((val) => ['open', 'closed'].includes(val), {
        message: 'Status must be either "open" or "closed"'
      })
      .optional()
      .nullable(),
    evidence_urls: z.array(z.string()).optional().nullable(),
  }).passthrough()
})
