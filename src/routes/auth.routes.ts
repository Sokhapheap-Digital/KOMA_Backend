import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { query } from '../db/index.js';
import { verifyTelegramAuth } from '../utils/telegramAuth.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../utils/jwt.js';
import { validateBody } from '../middlewares/validate.js';
import { authRateLimiter } from '../middlewares/rateLimiter.js';
import { env } from '../config/env.js';

const router = Router();

const telegramAuthSchema = z.object({
  id: z.number().int().positive(),
  first_name: z.string().min(1),
  last_name: z.string().optional(),
  username: z.string().optional(),
  photo_url: z.string().url().optional(),
  auth_date: z.number().int(),
  hash: z.string(),
});

router.post(
  '/telegram',
  authRateLimiter,
  validateBody(telegramAuthSchema),
  async (req: Request, res: Response): Promise<void> => {
    const payload = req.body;

    const verification = verifyTelegramAuth(payload);
    if (!verification.valid) {
      res.status(401).json({ error: verification.error || 'Invalid Telegram authentication' });
      return;
    }

    // Upsert parent record
    const fullName = [payload.first_name, payload.last_name].filter(Boolean).join(' ');

    const upsertRes = await query(
      `INSERT INTO parents (telegram_id, telegram_username, name, photo_url)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (telegram_id) DO UPDATE 
       SET telegram_username = EXCLUDED.telegram_username,
           name = CASE WHEN parents.name IS NULL OR parents.name = '' THEN EXCLUDED.name ELSE parents.name END,
           photo_url = COALESCE(EXCLUDED.photo_url, parents.photo_url),
           updated_at = NOW()
       RETURNING *`,
      [payload.id, payload.username || null, fullName, payload.photo_url || null]
    );

    const parent = upsertRes.rows[0];

    const tokenUser = {
      id: parent.id,
      telegramId: Number(parent.telegram_id),
      preferredLanguage: parent.preferred_language || 'kh',
    };

    const accessToken = signAccessToken(tokenUser);
    const refreshToken = signRefreshToken(tokenUser);

    // Save refresh token
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const ipAddress = req.ip || req.socket.remoteAddress || null;
    const userAgent = req.headers['user-agent'] || null;

    await query(
      `INSERT INTO refresh_tokens (parent_id, token, expires_at, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5)`,
      [parent.id, refreshToken, expiresAt, ipAddress, userAgent]
    );

    res.status(200).json({
      success: true,
      accessToken,
      refreshToken,
      parent: {
        id: parent.id,
        name: parent.name,
        nameKh: parent.name_kh || '',
        photoUrl: parent.photo_url || '',
        phone: parent.phone || '',
        email: parent.email || '',
        address: parent.address || '',
        telegramId: Number(parent.telegram_id),
        telegramUsername: parent.telegram_username || '',
        botConnected: Boolean(parent.bot_connected),
        preferredLanguage: parent.preferred_language || 'kh',
      },
    });
  }
);

router.post('/refresh', async (req: Request, res: Response): Promise<void> => {
  const { refreshToken } = req.body;
  if (!refreshToken || typeof refreshToken !== 'string') {
    res.status(400).json({ error: 'Refresh token is required.' });
    return;
  }

  const { valid, payload } = verifyRefreshToken(refreshToken);
  if (!valid || !payload) {
    res.status(401).json({ error: 'Invalid or expired refresh token.' });
    return;
  }

  // Check if token in database and not revoked
  const tokenRes = await query(
    `SELECT * FROM refresh_tokens WHERE token = $1 AND revoked = false AND expires_at > NOW()`,
    [refreshToken]
  );

  if (tokenRes.rows.length === 0) {
    res.status(401).json({ error: 'Refresh token has been revoked or expired.' });
    return;
  }

  const parentRes = await query(`SELECT * FROM parents WHERE id = $1`, [payload.sub]);
  if (parentRes.rows.length === 0) {
    res.status(401).json({ error: 'Parent record not found.' });
    return;
  }

  const parent = parentRes.rows[0];

  // Rotate tokens
  await query(`UPDATE refresh_tokens SET revoked = true WHERE token = $1`, [refreshToken]);

  const tokenUser = {
    id: parent.id,
    telegramId: Number(parent.telegram_id),
    preferredLanguage: parent.preferred_language || 'kh',
  };

  const newAccessToken = signAccessToken(tokenUser);
  const newRefreshToken = signRefreshToken(tokenUser);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  await query(
    `INSERT INTO refresh_tokens (parent_id, token, expires_at, ip_address, user_agent)
     VALUES ($1, $2, $3, $4, $5)`,
    [parent.id, newRefreshToken, expiresAt, req.ip || null, req.headers['user-agent'] || null]
  );

  res.status(200).json({
    success: true,
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
  });
});

router.post('/logout', async (req: Request, res: Response): Promise<void> => {
  const { refreshToken } = req.body;
  if (refreshToken) {
    await query(`UPDATE refresh_tokens SET revoked = true WHERE token = $1`, [refreshToken]);
  }
  res.status(200).json({ success: true, message: 'Logged out successfully.' });
});

// Demo / Developer Quick Login (active when DEMO_MODE=true)
router.post('/demo-login', async (req: Request, res: Response): Promise<void> => {
  if (!env.DEMO_MODE) {
    res.status(403).json({ error: 'Demo login is disabled in production.' });
    return;
  }

  const telegramId = req.body?.telegramId ? Number(req.body.telegramId) : 827364512;
  const telegramUsername = req.body?.telegramUsername || (telegramId === 827364512 ? 'sokhachan' : null);
  const name = req.body?.name || (telegramId === 827364512 ? 'Sokha Chan' : 'Parent User');
  const nameKh = req.body?.nameKh || (telegramId === 827364512 ? 'ចាន់ សុខា' : name);

  // Fetch or upsert demo/test parent
  const upsertRes = await query(
    `INSERT INTO parents (telegram_id, telegram_username, name, name_kh, phone, email, address, preferred_language)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (telegram_id) DO UPDATE 
     SET name = EXCLUDED.name,
         telegram_username = COALESCE(EXCLUDED.telegram_username, parents.telegram_username)
     RETURNING *`,
    [
      telegramId,
      telegramUsername,
      name,
      nameKh,
      '+855 12 345 678',
      'test.parent@koma.health',
      'Phnom Penh, Cambodia',
      'kh',
    ]
  );

  const parent = upsertRes.rows[0];

  const tokenUser = {
    id: parent.id,
    telegramId: Number(parent.telegram_id),
    preferredLanguage: parent.preferred_language || 'kh',
  };

  const accessToken = signAccessToken(tokenUser);
  const refreshToken = signRefreshToken(tokenUser);

  res.status(200).json({
    success: true,
    accessToken,
    refreshToken,
    parent: {
      id: parent.id,
      name: parent.name,
      nameKh: parent.name_kh || '',
      photoUrl: parent.photo_url || '',
      phone: parent.phone || '',
      email: parent.email || '',
      address: parent.address || '',
      telegramId: Number(parent.telegram_id),
      telegramUsername: parent.telegram_username || '',
      botConnected: Boolean(parent.bot_connected),
      preferredLanguage: parent.preferred_language || 'kh',
    },
  });
});

export default router;
