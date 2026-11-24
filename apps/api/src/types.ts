import { SchoolRole } from '@school-saas/contracts';

export interface UserTokenPayload {
  userId: string;
  email: string;
  tokenVersion: number;
  isSaasAdmin: boolean;
  schoolId?: string;
  role?: SchoolRole;
}

declare module 'fastify' {
  interface FastifyRequest {
    userPayload?: UserTokenPayload;
    schoolContext?: {
      id: string;
      code: string;
      name: string;
      status: string;
      minAppVersion: string;
    };
    schoolMembership?: {
      id: string;
      role: SchoolRole;
      isActive: boolean;
    };
  }
}
