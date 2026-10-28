import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { query } from '../db/index.js';
import { authenticate } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';
import { executeReminderCron } from '../services/cronWorker.js';
import { telegramBotService } from '../services/telegramBotService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { toIsoDate } from '../utils/ageCalculator.js';
import { env } from '../config/env.js';

const router = Router();

/** Developer/maintenance endpoints are open to everyone only in DEMO_MODE; otherwise to ADMIN_TELEGRAM_IDS. */
function isPrivileged(req: Request): boolean {
  return env.DEMO_MODE || env.ADMIN_TELEGRAM_IDS.includes(Number(req.user?.telegramId));
}

const developerSendSchema = z.object({
  telegramId: z.number().int().positive('Telegram ID must be a valid positive integer'),
  childName: z.string().min(1, 'childName is required'),
  vaccineName: z.string().min(1, 'vaccineName is required'),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'dueDate must be YYYY-MM-DD'),
  daysRemaining: z.number().int().min(0, 'daysRemaining must be between 0 and 365').max(365),
  reminderId: z.string().optional(),
  language: z.enum(['en', 'kh']).optional(),
  customMessage: z.string().optional(),
});

/**
 * Returns upcoming due and overdue vaccines for the authenticated parent's children.
 * Includes Remaining Time Till Vaccination Due Date (measured in days) and read status.
 */
router.get('/due', authenticate, asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const parentId = req.user!.id;

  const resDue = await query(
    `SELECT 
       v.id as vaccine_id,
       v.category,
       v.name_en,
       v.name_kh,
       v.dose_number,
       v.total_doses,
       v.due_date,
       (v.due_date - CURRENT_DATE) as days_remaining,
       v.is_custom,
       c.id as child_id,
       c.name as child_name,
       c.name_kh as child_name_kh,
       c.photo_url as child_photo_url,
       c.color_theme,
       r.id as latest_reminder_id,
       r.is_read as reminder_is_read,
       r.read_at as reminder_read_at,
       r.sent_at as reminder_sent_at
     FROM child_vaccines v
     JOIN children c ON v.child_id = c.id
     LEFT JOIN LATERAL (
       SELECT id, is_read, read_at, sent_at
       FROM vaccine_reminders
       WHERE vaccine_id = v.id
       ORDER BY sent_at DESC
       LIMIT 1
     ) r ON true
     WHERE c.parent_id = $1 
       AND v.is_completed = false
       AND v.due_date <= CURRENT_DATE + INTERVAL '7 days'
     ORDER BY v.due_date ASC`,
    [parentId]
  );

  const dueReminders = resDue.rows.map((row) => {
    const daysRemaining = parseInt(row.days_remaining, 10);
    return {
      id: `rem-${row.vaccine_id}`,
      childId: row.child_id,
      childName: row.child_name,
      childNameKh: row.child_name_kh || '',
      childPhotoUrl: row.child_photo_url || '',
      colorTheme: row.color_theme || '#36B37E',
      vaccineDoseId: row.vaccine_id,
      vaccineNameEn: row.name_en,
      vaccineNameKh: row.name_kh,
      category: row.category,
      doseNumber: row.dose_number,
      totalDoses: row.total_doses,
      isCustom: row.is_custom,
      dueDate: toIsoDate(row.due_date),
      remainingTimeTillVaccinationDueDate: daysRemaining,
      daysRemaining,
      isOverdue: daysRemaining < 0,
      isUrgent: daysRemaining <= 1,
      reminderStatus: row.latest_reminder_id ? {
        reminderId: row.latest_reminder_id,
        isRead: Boolean(row.reminder_is_read),
        readAt: row.reminder_read_at ? row.reminder_read_at.toISOString() : null,
        sentAt: row.reminder_sent_at ? row.reminder_sent_at.toISOString() : null,
      } : null,
    };
  });

  res.status(200).json({ dueReminders });
}));

/**
 * Read Function (REST API):
 * Allows the client or webhook to acknowledge that the parent has seen/read the reminder.
 */
const markReadHandler = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { reminderId } = req.params;
  const result = await telegramBotService.markReminderAsRead(reminderId, req.user!.id);

  if (!result.success) {
    res.status(404).json({ error: 'Reminder record not found.' });
    return;
  }

  res.status(200).json({
    success: true,
    message: 'Reminder successfully marked as seen.',
    reminder: result.reminder,
  });
});

router.put('/:reminderId/read', authenticate, markReadHandler);
router.post('/:reminderId/read', authenticate, markReadHandler);

/**
 * Read Function (Browser Fallback):
 * When parent taps the confirmation link in Telegram, renders a responsive confirmation page.
 */
router.get('/:reminderId/read', asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { reminderId } = req.params;
  await telegramBotService.markReminderAsRead(reminderId);

  res.status(200).send(`
    <!DOCTYPE html>
    <html lang="km">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>KOMA - ការទទួលស្គាល់ការរំលឹក / Reminder Acknowledged</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #f0fdf4; color: #1e293b; text-align: center; padding: 20px; }
        .card { background: white; border-radius: 16px; padding: 32px 24px; box-shadow: 0 10px 25px rgba(0,0,0,0.05); max-width: 420px; width: 100%; border-top: 6px solid #16a34a; }
        .icon { font-size: 54px; margin-bottom: 16px; }
        h1 { font-size: 22px; color: #166534; margin: 0 0 12px; }
        p { font-size: 15px; color: #475569; line-height: 1.6; margin: 0 0 16px; }
        .time { font-size: 13px; color: #94a3b8; }
      </style>
    </head>
    <body>
      <div class="card">
        <div class="icon">✅</div>
        <h1>បានទទួលស្គាល់រួចរាល់!</h1>
        <p>លោកអ្នកបានបញ្ជាក់ថាបានឃើញការរំលឹកកាលវិភាគវ៉ាក់សាំងនេះរួចហើយ។ សូមអរគុណដែលបានយកចិត្តទុកដាក់លើសុខភាពកូនលោកអ្នក!</p>
        <p style="font-size: 14px; color: #64748b;">You have successfully marked this vaccine reminder as seen. Thank you for staying proactive about your child's health!</p>
        <div class="time">KOMA Child Health Companion • ${new Date().toLocaleTimeString()}</div>
      </div>
    </body>
    </html>
  `);
}));

/**
 * Developer Function:
 * Sends a reminder to parent Telegram information based on developer-specified parameters.
 */
router.post(
  '/developer-send',
  authenticate,
  validateBody(developerSendSchema),
  asyncHandler(async (req: Request, res: Response): Promise<void> => {
    if (!isPrivileged(req) && req.body.telegramId !== Number(req.user!.telegramId)) {
      res.status(403).json({ error: 'You can only send test reminders to your own Telegram account.' });
      return;
    }

    const result = await telegramBotService.sendDeveloperReminder(req.body);

    res.status(200).json({
      success: result.success,
      message: result.success
        ? 'Developer test reminder dispatched successfully.'
        : `Failed to dispatch developer reminder: ${result.error}`,
      result,
    });
  })
);

/**
 * Parent Telegram Bot Connectivity Status:
 * Reports whether the parent has established connectivity with the Telegram bot.
 */
router.get('/connectivity', authenticate, asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const parentId = req.user!.id;
  const result = await query(
    `SELECT telegram_id, telegram_username, telegram_chat_id, bot_connected, bot_connected_at 
     FROM parents WHERE id = $1`,
    [parentId]
  );

  if (result.rows.length === 0) {
    res.status(404).json({ error: 'Parent record not found.' });
    return;
  }

  const p = result.rows[0];
  res.status(200).json({
    telegramId: Number(p.telegram_id),
    telegramUsername: p.telegram_username,
    telegramChatId: p.telegram_chat_id ? Number(p.telegram_chat_id) : null,
    botConnected: Boolean(p.bot_connected),
    botConnectedAt: p.bot_connected_at ? p.bot_connected_at.toISOString() : null,
    botUsername: env.TELEGRAM_BOT_USERNAME,
  });
}));

/**
 * Triggers reminder cron run manually.
 */
router.post('/trigger-cron', authenticate, asyncHandler(async (req: Request, res: Response): Promise<void> => {
  if (!isPrivileged(req)) {
    res.status(403).json({ error: 'Only administrators can trigger the reminder worker.' });
    return;
  }

  const result = await executeReminderCron();
  res.status(200).json({
    success: true,
    message: 'Manual reminder and birthday cron run triggered.',
    result,
  });
}));

export default router;
