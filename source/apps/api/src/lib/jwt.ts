import jwt from 'jsonwebtoken';
import { createHash, randomBytes } from 'node:crypto';
import { config } from '../config.js';
import type { Role } from '@sambhal/types';

export type AccessClaims = {
  sub: string;
  circles: { id: string; role: Role }[];
  staff: boolean;
};

export function signAccessToken(claims: AccessClaims): string {
  return jwt.sign(claims, config.JWT_SECRET, {
    expiresIn: `${config.ACCESS_TOKEN_TTL_MIN}m`,
    issuer: 'sambhal',
  });
}

export function verifyAccessToken(token: string): AccessClaims | 'expired' | null {
  try {
    return jwt.verify(token, config.JWT_SECRET, { issuer: 'sambhal' }) as AccessClaims;
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) return 'expired';
    return null;
  }
}

/** Refresh tokens are opaque and stored only as a hash, so a database leak is not a session leak. */
export function newRefreshToken(): { token: string; hash: string } {
  const token = randomBytes(40).toString('base64url');
  return { token, hash: hashToken(token) };
}

export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');
