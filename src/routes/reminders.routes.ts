import { Router, Request, Response } from 'express';
import { query } from '../db/index.js';
import { authenticate } from '../middlewares/auth.js';
import { executeReminderCron } from '../services/cronWorker.js';

const router = Router();

router.get('/due', authenticate, async (req: Request, res: Response): Promise<void> => {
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
       c.id as child_id,
       c.name as child_name,
       c.name_kh as child_name_kh,
       c.photo_url as child_photo_url,
       c.color_theme
     FROM child_vaccines v
     JOIN children c ON v.child_id = c.id
     WHERE c.parent_id = $1 
       AND v.is_completed = false
       AND v.due_date <= CURRENT_DATE + INTERVAL '7 days'
     ORDER BY v.due_date ASC`,
    [parentId]
  );

  const dueReminders = resDue.rows.map((row) => ({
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
    dueDate: row.due_date.toISOString().split('T')[0],
    daysRemaining: parseInt(row.days_remaining, 10),
    isOverdue: parseInt(row.days_remaining, 10) < 0,
    isUrgent: parseInt(row.days_remaining, 10) <= 1,
  }));

  res.status(200).json({ dueReminders });
});

router.post('/trigger-cron', authenticate, async (req: Request, res: Response): Promise<void> => {
  const result = await executeReminderCron();
  res.status(200).json({
    success: true,
    message: 'Manual reminder and birthday cron run triggered.',
    result,
  });
});

export default router;
