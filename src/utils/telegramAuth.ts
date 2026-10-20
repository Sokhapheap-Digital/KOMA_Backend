import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { TelegramAuthPayload } from '../types/index.js';

export function verifyTelegramAuth(payload: TelegramAuthPayload): { valid: boolean; error?: string } {
  // If in demo mode and bot token is not configured or mock payload, bypass verification
  if (env.DEMO_MODE && (!env.TELEGRAM_BOT_TOKEN || env.TELEGRAM_BOT_TOKEN.startsWith('123456'))) {
    return { valid: true };
  }

  if (!env.TELEGRAM_BOT_TOKEN) {
    return { valid: false, error: 'Telegram Bot Token is not configured on the server.' };
  }

  // 1. Validate payload fields
  if (
    !payload ||
    typeof payload !== 'object' ||
    typeof payload.hash !== 'string' ||
    !/^[a-f\d]{64}$/i.test(payload.hash) ||
    !Number.isSafeInteger(Number(payload.id)) ||
    Number(payload.id) <= 0 ||
    typeof payload.first_name !== 'string' ||
    !payload.first_name.trim() ||
    !Number.isSafeInteger(Number(payload.auth_date))
  ) {
    return { valid: false, error: 'Invalid Telegram authentication payload.' };
  }

  // 2. Freshness check: reject requests older than 24 hours (86400 seconds)
  const authDate = Number(payload.auth_date);
  const now = Math.floor(Date.now() / 1000);
  if (authDate > now + 60 || now - authDate > 86400) {
    return { valid: false, error: 'Telegram authentication has expired.' };
  }

  // 3. Construct data check string
  const entries = Object.entries(payload).filter(([k]) => k !== 'hash');
  const dataCheckString = entries
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, val]) => `${key}=${val}`)
    .join('\n');

  // 4. Secret key = SHA256(botToken)
  const secretKey = createHash('sha256').update(env.TELEGRAM_BOT_TOKEN).digest();

  // 5. Expected hash = HMAC-SHA256(secretKey, dataCheckString)
  const expectedHash = createHmac('sha256', secretKey).update(dataCheckString).digest();
  const receivedHash = Buffer.from(payload.hash, 'hex');

  // 6. Timing-safe comparison to prevent timing attacks
  if (expectedHash.length !== receivedHash.length || !timingSafeEqual(expectedHash, receivedHash)) {
    return { valid: false, error: 'Telegram signature verification failed.' };
  }

  return { valid: true };
}
