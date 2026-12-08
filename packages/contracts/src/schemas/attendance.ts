import { z } from 'zod';
import { AttendanceStatus } from '../enums.js';

export const BulkAttendanceItemSchema = z.object({
  studentId: z.string().uuid(),
  status: z.nativeEnum(AttendanceStatus),
});

export const BulkAttendanceRequestSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  records: z.array(BulkAttendanceItemSchema).min(1),
  idempotencyKey: z.string().min(8),
}).superRefine((request, context) => {
  const ids = new Set<string>();
  request.records.forEach((record, index) => {
    if (ids.has(record.studentId)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['records', index, 'studentId'],
        message: 'A student can appear only once in a bulk attendance request.',
      });
    }
    ids.add(record.studentId);
  });
});

export type BulkAttendanceRequest = z.infer<typeof BulkAttendanceRequestSchema>;

export const BulkAttendanceResponseSchema = z.object({
  success: z.boolean(),
  count: z.number(),
  duplicatesIgnored: z.number().optional(),
  idempotencyKey: z.string(),
});

export type BulkAttendanceResponse = z.infer<typeof BulkAttendanceResponseSchema>;
