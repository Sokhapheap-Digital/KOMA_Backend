import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AuthenticatedUser } from '../types/index.js';

export function signAccessToken(user: AuthenticatedUser): string {
  return jwt.sign(
    {
      sub: user.id,
      telegramId: user.telegramId,
      preferredLanguage: user.preferredLanguage,
      type: 'access',
    },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN as any }
  );
}

export function signRefreshToken(user: AuthenticatedUser): string {
  return jwt.sign(
    {
      sub: user.id,
      telegramId: user.telegramId,
      type: 'refresh',
    },
    env.JWT_REFRESH_SECRET,
    // jwtid keeps tokens issued to the same user within one second distinct (refresh_tokens.token is UNIQUE).
    { expiresIn: env.JWT_REFRESH_EXPIRES_IN as any, jwtid: randomUUID() }
  );
}

export function verifyAccessToken(token: string): { valid: boolean; payload?: any; error?: string } {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET);
    return { valid: true, payload };
  } catch (err: any) {
    return { valid: false, error: err.message };
  }
}

export function verifyRefreshToken(token: string): { valid: boolean; payload?: any; error?: string } {
  try {
    const payload = jwt.verify(token, env.JWT_REFRESH_SECRET);
    return { valid: true, payload };
  } catch (err: any) {
    return { valid: false, error: err.message };
  }
}
