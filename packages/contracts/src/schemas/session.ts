import { z } from 'zod';
import { SchoolRole, SchoolStatus } from '../enums.js';

export const SessionVerifyResponseSchema = z.object({
  valid: z.boolean(),
  userId: z.string().uuid(),
  email: z.string().email(),
  isActive: z.boolean(),
  isSaasAdmin: z.boolean(),
  tokenVersion: z.number(),
  school: z
    .object({
      id: z.string().uuid(),
      code: z.string(),
      name: z.string(),
      status: z.nativeEnum(SchoolStatus),
      minAppVersion: z.string(),
      role: z.nativeEnum(SchoolRole),
    })
    .nullable(),
});

export type SessionVerifyResponse = z.infer<typeof SessionVerifyResponseSchema>;
