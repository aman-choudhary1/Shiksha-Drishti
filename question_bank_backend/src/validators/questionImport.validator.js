const { z } = require('zod');

const importOptionsSchema = z.object({
  mode: z.enum(['strict', 'partial']).default('strict'),
  duplicate_policy: z.enum(['reject_duplicates', 'skip_existing', 'replace_exam']).default('reject_duplicates'),
  exam_name: z.string().trim().max(200).optional(),
  year: z.coerce.number().int().min(1900).max(2100).optional(),
  language: z.string().trim().max(30).optional(),
  confirm_replace: z.coerce.boolean().optional().default(false),
});

const questionFilterSchema = z.object({
  examId: z.coerce.number().int().positive().optional(),
  subjectId: z.coerce.number().int().positive().optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

module.exports = {
  importOptionsSchema,
  questionFilterSchema,
};
