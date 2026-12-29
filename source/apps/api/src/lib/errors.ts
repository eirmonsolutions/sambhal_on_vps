import type { ErrorCode } from '@sambhal/types';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly fields?: { path: string; message: string }[],
    readonly retryAfterSec?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const badRequest = (message: string, fields?: { path: string; message: string }[]) =>
  new ApiError(422, 'invalid', message, fields);

export const unauthenticated = (message = 'Sign in to continue.') =>
  new ApiError(401, 'unauthenticated', message);

export const tokenExpired = () =>
  new ApiError(401, 'token_expired', 'Your session has expired.');

export const notAMember = () =>
  new ApiError(403, 'not_a_member', 'You no longer have access to this circle.');

export const roleForbidden = (message = 'Your role does not have access to this.') =>
  new ApiError(403, 'role_forbidden', message);

export const notFound = (what = 'That') =>
  new ApiError(404, 'not_found', `${what} could not be found.`);

export const conflict = (message: string, code: ErrorCode = 'conflict') =>
  new ApiError(409, code, message);

export const rateLimited = (retryAfterSec: number, message = 'Too many attempts. Try again shortly.') =>
  new ApiError(429, 'rate_limited', message, undefined, retryAfterSec);
