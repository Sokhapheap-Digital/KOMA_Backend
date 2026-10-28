import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const DEFAULT_ACCESS_SECRET = 'koma_jwt_access_secret_change_in_production_32bytes';
const DEFAULT_REFRESH_SECRET = 'koma_jwt_refresh_secret_change_in_production_32bytes';

const envSchema = z.object({
  PORT: z.string().default('8000').transform(Number),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_ACCESS_SECRET: z.string().default(DEFAULT_ACCESS_SECRET),
  JWT_REFRESH_SECRET: z.string().default(DEFAULT_REFRESH_SECRET),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('30d'),
  TELEGRAM_BOT_TOKEN: z.string().default(''),
  TELEGRAM_BOT_USERNAME: z.string().default('koma_login_bot'),
  // Required to accept POST /api/v1/telegram/webhook; must match the secret_token given to setWebhook.
  TELEGRAM_WEBHOOK_SECRET: z.string().default(''),
  // Comma-separated Telegram user IDs allowed to use the developer reminder and manual cron endpoints.
  ADMIN_TELEGRAM_IDS: z
    .string()
    .default('')
    .transform((v) =>
      v
        .split(',')
        .map((id) => Number(id.trim()))
        .filter((id) => Number.isSafeInteger(id) && id > 0)
    ),
  CORS_ORIGINS: z.string().default('*'),
  // Demo login lets anyone sign in as any Telegram ID, so it must be opted into explicitly.
  DEMO_MODE: z.string().default('false').transform((v) => v === 'true'),
  UPLOAD_DIR: z.string().default('./uploads'),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('❌ Invalid environment variables:', parsedEnv.error.format());
  process.exit(1);
}

if (parsedEnv.data.NODE_ENV === 'production') {
  const weakSecrets = (
    [
      ['JWT_ACCESS_SECRET', parsedEnv.data.JWT_ACCESS_SECRET, DEFAULT_ACCESS_SECRET],
      ['JWT_REFRESH_SECRET', parsedEnv.data.JWT_REFRESH_SECRET, DEFAULT_REFRESH_SECRET],
    ] as const
  ).filter(([, value, fallback]) => value === fallback || value.length < 32);

  if (weakSecrets.length > 0) {
    console.error(
      `❌ Refusing to start in production with default or short JWT secrets: ${weakSecrets.map(([name]) => name).join(', ')}`
    );
    process.exit(1);
  }
}

export const env = parsedEnv.data;
