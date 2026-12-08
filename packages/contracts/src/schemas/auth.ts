import { z } from 'zod';
import { SchoolRole } from '../enums.js';

export const LoginRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  schoolId: z.string().uuid().optional(),
  schoolDomain: z.string().max(253).optional(),
});

export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const LoginResponseSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  user: z.object({
    id: z.string().uuid(),
    email: z.string().email(),
    isSaasAdmin: z.boolean(),
    activeSchoolId: z.string().uuid().nullable().optional(),
    memberships: z.array(
      z.object({
        schoolId: z.string().uuid(),
        schoolName: z.string(),
        role: z.nativeEnum(SchoolRole),
      })
    ),
  }),
});

export type LoginResponse = z.infer<typeof LoginResponseSchema>;

export const RefreshTokenRequestSchema = z.object({
  refreshToken: z.string(),
});

export type RefreshTokenRequest = z.infer<typeof RefreshTokenRequestSchema>;
