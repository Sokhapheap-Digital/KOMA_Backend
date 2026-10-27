import { Router, Request, Response } from 'express';
import { z } from 'zod';
import bcrypt from 'bcrypt';
import { query } from '../db/index.js';
import { authenticate } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';

const router = Router();

const updateProfileSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  nameKh: z.string().max(100).optional(),
  phone: z.string().max(20).optional(),
  email: z.string().email().or(z.literal('')).optional(),
  address: z.string().max(255).optional(),
  photoUrl: z.string().url().or(z.literal('')).optional(),
  preferredLanguage: z.enum(['en', 'kh']).optional(),
});

const updatePinSchema = z.object({
  currentPin: z.string().optional(),
  newPin: z.string().regex(/^\d{4,6}$/, 'PIN must be between 4 and 6 digits'),
});

const verifyPinSchema = z.object({
  pin: z.string().regex(/^\d{4,6}$/, 'PIN must be between 4 and 6 digits'),
});

router.get('/profile', authenticate, async (req: Request, res: Response): Promise<void> => {
  const parentId = req.user!.id;
  const result = await query(`SELECT * FROM parents WHERE id = $1`, [parentId]);

  if (result.rows.length === 0) {
    res.status(404).json({ error: 'Parent profile not found.' });
    return;
  }

  const p = result.rows[0];
  res.status(200).json({
    id: p.id,
    name: p.name,
    nameKh: p.name_kh || '',
    photoUrl: p.photo_url || '',
    phone: p.phone || '',
    email: p.email || '',
    address: p.address || '',
    telegramId: Number(p.telegram_id),
    telegramUsername: p.telegram_username || '',
    telegramChatId: p.telegram_chat_id ? Number(p.telegram_chat_id) : null,
    botConnected: Boolean(p.bot_connected),
    botConnectedAt: p.bot_connected_at ? p.bot_connected_at.toISOString() : null,
    preferredLanguage: p.preferred_language || 'kh',
    hasAppPin: Boolean(p.app_pin_hash),
    createdAt: p.created_at.toISOString(),
  });
});

router.put(
  '/profile',
  authenticate,
  validateBody(updateProfileSchema),
  async (req: Request, res: Response): Promise<void> => {
    const parentId = req.user!.id;
    const body = req.body;

    const fields: string[] = [];
    const values: any[] = [];
    let idx = 1;

    if (body.name !== undefined) {
      fields.push(`name = $${idx++}`);
      values.push(body.name);
    }
    if (body.nameKh !== undefined) {
      fields.push(`name_kh = $${idx++}`);
      values.push(body.nameKh);
    }
    if (body.phone !== undefined) {
      fields.push(`phone = $${idx++}`);
      values.push(body.phone);
    }
    if (body.email !== undefined) {
      fields.push(`email = $${idx++}`);
      values.push(body.email);
    }
    if (body.address !== undefined) {
      fields.push(`address = $${idx++}`);
      values.push(body.address);
    }
    if (body.photoUrl !== undefined) {
      fields.push(`photo_url = $${idx++}`);
      values.push(body.photoUrl);
    }
    if (body.preferredLanguage !== undefined) {
      fields.push(`preferred_language = $${idx++}`);
      values.push(body.preferredLanguage);
    }

    if (fields.length === 0) {
      res.status(400).json({ error: 'No fields provided to update.' });
      return;
    }

    fields.push(`updated_at = NOW()`);
    values.push(parentId);

    const updateRes = await query(
      `UPDATE parents SET ${fields.join(', ')} WHERE id = $${idx++} RETURNING *`,
      values
    );

    const p = updateRes.rows[0];
    res.status(200).json({
      id: p.id,
      name: p.name,
      nameKh: p.name_kh || '',
      photoUrl: p.photo_url || '',
      phone: p.phone || '',
      email: p.email || '',
      address: p.address || '',
      telegramId: Number(p.telegram_id),
      telegramUsername: p.telegram_username || '',
      preferredLanguage: p.preferred_language || 'kh',
      hasAppPin: Boolean(p.app_pin_hash),
    });
  }
);

router.put(
  '/pin',
  authenticate,
  validateBody(updatePinSchema),
  async (req: Request, res: Response): Promise<void> => {
    const parentId = req.user!.id;
    const { currentPin, newPin } = req.body;

    const parentRes = await query(`SELECT app_pin_hash FROM parents WHERE id = $1`, [parentId]);
    const existingHash = parentRes.rows[0]?.app_pin_hash;

    if (existingHash) {
      if (!currentPin) {
        res.status(400).json({ error: 'Current PIN is required to change PIN.' });
        return;
      }
      const match = await bcrypt.compare(currentPin, existingHash);
      if (!match) {
        res.status(401).json({ error: 'Current PIN is incorrect.' });
        return;
      }
    }

    const newHash = await bcrypt.hash(newPin, 10);
    await query(`UPDATE parents SET app_pin_hash = $1, updated_at = NOW() WHERE id = $2`, [newHash, parentId]);

    res.status(200).json({ success: true, message: 'App lock PIN updated successfully.' });
  }
);

router.post(
  '/pin/verify',
  authenticate,
  validateBody(verifyPinSchema),
  async (req: Request, res: Response): Promise<void> => {
    const parentId = req.user!.id;
    const { pin } = req.body;

    const parentRes = await query(`SELECT app_pin_hash FROM parents WHERE id = $1`, [parentId]);
    const existingHash = parentRes.rows[0]?.app_pin_hash;

    if (!existingHash) {
      res.status(400).json({ error: 'No PIN has been configured for this account.' });
      return;
    }

    const match = await bcrypt.compare(pin, existingHash);
    if (!match) {
      res.status(401).json({ valid: false, error: 'Incorrect PIN.' });
      return;
    }

    res.status(200).json({ valid: true });
  }
);

export default router;
