import { z } from 'zod';
import { FeeInvoiceStatus } from '../enums.js';

export const FeeInvoiceItemSchema = z.object({
  id: z.string().uuid(),
  studentId: z.string().uuid(),
  academicYearId: z.string().uuid(),
  totalPaise: z.string(), // Stringified BigInt to safely cross JSON boundaries
  paidPaise: z.string(),
  dueDate: z.string(),
  status: z.nativeEnum(FeeInvoiceStatus),
});

export type FeeInvoiceItem = z.infer<typeof FeeInvoiceItemSchema>;

export const RecordPaymentRequestSchema = z.object({
  invoiceId: z.string().uuid(),
  amountPaise: z.number().int().positive(),
  idempotencyKey: z.string().min(8),
  notes: z.string().optional(),
});

export type RecordPaymentRequest = z.infer<typeof RecordPaymentRequestSchema>;
