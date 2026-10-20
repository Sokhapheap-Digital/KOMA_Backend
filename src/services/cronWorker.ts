import cron from 'node-cron';
import { query } from '../db/index.js';
import { telegramBotService } from './telegramBotService.js';
import { calculateAge } from '../utils/ageCalculator.js';

export async function executeReminderCron(): Promise<{ remindersSent: number; birthdaysSent: number }> {
  console.log('⏰ Running daily KOMA automated Telegram notification worker...');
  let remindersSent = 0;
  let birthdaysSent = 0;

  try {
    // 1. 7-Day Upcoming Reminders & Due Today Alerts
    const dueVaccinesRes = await query(`
      SELECT 
        v.id as vaccine_id,
        v.name_en,
        v.name_kh,
        v.due_date,
        (v.due_date - CURRENT_DATE) as days_remaining,
        c.name as child_name,
        c.name_kh as child_name_kh,
        p.telegram_id,
        p.preferred_language
      FROM child_vaccines v
      JOIN children c ON v.child_id = c.id
      JOIN parents p ON c.parent_id = p.id
      WHERE v.is_completed = false
        AND (v.due_date = CURRENT_DATE OR v.due_date = CURRENT_DATE + INTERVAL '7 days')
        AND p.telegram_id IS NOT NULL
    `);

    for (const row of dueVaccinesRes.rows) {
      const lang = row.preferred_language === 'en' ? 'en' : 'kh';
      const childName = (lang === 'kh' && row.child_name_kh) ? row.child_name_kh : row.child_name;
      const vaccineName = (lang === 'kh' && row.name_kh) ? row.name_kh : row.name_en;
      const dueDateStr = row.due_date.toISOString().split('T')[0];
      const daysRemaining = parseInt(row.days_remaining, 10);

      const success = await telegramBotService.sendVaccineReminder(
        Number(row.telegram_id),
        childName,
        vaccineName,
        dueDateStr,
        daysRemaining,
        lang
      );

      if (success) remindersSent++;
    }

    // 2. Birthday Celebrations
    const birthdaysRes = await query(`
      SELECT 
        c.id as child_id,
        c.name as child_name,
        c.name_kh as child_name_kh,
        c.birth_date,
        p.telegram_id,
        p.preferred_language
      FROM children c
      JOIN parents p ON c.parent_id = p.id
      WHERE EXTRACT(MONTH FROM c.birth_date) = EXTRACT(MONTH FROM CURRENT_DATE)
        AND EXTRACT(DAY FROM c.birth_date) = EXTRACT(DAY FROM CURRENT_DATE)
        AND p.telegram_id IS NOT NULL
    `);

    for (const row of birthdaysRes.rows) {
      const lang = row.preferred_language === 'en' ? 'en' : 'kh';
      const childName = (lang === 'kh' && row.child_name_kh) ? row.child_name_kh : row.child_name;
      const birthDateStr = row.birth_date.toISOString().split('T')[0];
      const age = calculateAge(birthDateStr);

      const success = await telegramBotService.sendBirthdayGreeting(
        Number(row.telegram_id),
        childName,
        age.years,
        lang
      );

      if (success) birthdaysSent++;
    }

    console.log(`✅ Daily reminder worker finished. Sent ${remindersSent} reminders and ${birthdaysSent} birthday cards.`);
  } catch (err) {
    console.error('Error during KOMA notification worker:', err);
  }

  return { remindersSent, birthdaysSent };
}

export function startCronWorker() {
  // Schedule every day at 08:00 AM UTC+7 (01:00 AM UTC)
  cron.schedule(
    '0 8 * * *',
    async () => {
      await executeReminderCron();
    },
    {
      timezone: 'Asia/Phnom_Penh',
    }
  );
  console.log('📅 KOMA Daily Telegram Notification Worker scheduled for 08:00 AM (Indochina Time UTC+7).');
}
