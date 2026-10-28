import cron from 'node-cron';
import { query } from '../db/index.js';
import { telegramBotService } from './telegramBotService.js';
import { calculateAge, toIsoDate } from '../utils/ageCalculator.js';
import { env } from '../config/env.js';

export interface ReminderCronResult {
  remindersSent: number;
  remindersSkippedAlreadySent: number;
  unconnectedParentsCount: number;
  birthdaysSent: number;
}

const DAILY_RUN_TIMEZONE = 'Asia/Phnom_Penh';
const DAILY_RUN_HOUR = 8;

/** True from 08:00 until midnight Phnom Penh time, i.e. once today's scheduled run time has passed. */
export function isPastDailyRunTime(date: Date = new Date()): boolean {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: DAILY_RUN_TIMEZONE, hour: '2-digit', hourCycle: 'h23' }).format(date)
  );
  return hour >= DAILY_RUN_HOUR;
}

/**
 * Executes the daily KOMA notification worker.
 * Sends reminders at 7, 6, 5, 4, 3, 2, 1, and 0 days remaining till Vaccination Due Date.
 * Includes interactive Read/Seen button for each reminder.
 */
export async function executeReminderCron(): Promise<ReminderCronResult> {
  console.log('⏰ Running daily KOMA automated Telegram notification worker...');
  let remindersSent = 0;
  let remindersSkippedAlreadySent = 0;
  let unconnectedParentsCount = 0;
  let birthdaysSent = 0;

  try {
    // 1. Fetch incomplete vaccines with Remaining Time Till Vaccination Due Date between 0 and 7 days
    const dueVaccinesRes = await query(`
      SELECT 
        v.id as vaccine_id,
        v.name_en,
        v.name_kh,
        v.due_date,
        (v.due_date - CURRENT_DATE) as days_remaining,
        c.id as child_id,
        c.name as child_name,
        c.name_kh as child_name_kh,
        p.id as parent_id,
        p.telegram_id,
        p.telegram_username,
        p.telegram_chat_id,
        p.bot_connected,
        p.preferred_language
      FROM child_vaccines v
      JOIN children c ON v.child_id = c.id
      JOIN parents p ON c.parent_id = p.id
      WHERE v.is_completed = false
        AND (v.due_date - CURRENT_DATE) >= 0
        AND (v.due_date - CURRENT_DATE) <= 7
        AND p.telegram_id IS NOT NULL
      ORDER BY (v.due_date - CURRENT_DATE) ASC
    `);

    for (const row of dueVaccinesRes.rows) {
      const daysRemaining = parseInt(row.days_remaining, 10);
      const targetTelegramId = Number(row.telegram_chat_id || row.telegram_id);

      // Check bot connectivity: We cannot contact the Telegram User unless they have contacted the bot first
      // In DEMO_MODE, we allow sending or mocking even if bot_connected is not yet true
      if (!row.bot_connected && !env.DEMO_MODE) {
        console.log(`⚠️ Telegram parent ${row.telegram_username || row.telegram_id} has not yet contacted the bot. Connectivity not established yet.`);
        unconnectedParentsCount++;
        continue;
      }

      const dueDateStr = toIsoDate(row.due_date);
      const lang = row.preferred_language === 'en' ? 'en' : 'kh';
      const childName = (lang === 'kh' && row.child_name_kh) ? row.child_name_kh : row.child_name;
      const vaccineName = (lang === 'kh' && row.name_kh) ? row.name_kh : row.name_en;

      // Check if reminder was already recorded and sent today for this exact days_remaining
      const existingReminder = await query(
        `SELECT id FROM vaccine_reminders 
         WHERE vaccine_id = $1 AND days_remaining = $2 AND sent_date = CURRENT_DATE`,
        [row.vaccine_id, daysRemaining]
      );

      if (existingReminder.rows.length > 0) {
        remindersSkippedAlreadySent++;
        continue;
      }

      // Record reminder entry in vaccine_reminders (default is_read = false)
      const insertReminderRes = await query(
        `INSERT INTO vaccine_reminders 
          (vaccine_id, child_id, parent_id, days_remaining, due_date, is_read, sent_date)
         VALUES ($1, $2, $3, $4, $5, false, CURRENT_DATE)
         RETURNING id`,
        [row.vaccine_id, row.child_id, row.parent_id, daysRemaining, dueDateStr]
      );

      const reminderId = insertReminderRes.rows[0].id;

      // Dispatch Telegram message with Read Button
      const dispatchRes = await telegramBotService.sendVaccineReminderWithReadButton({
        telegramId: targetTelegramId,
        childName,
        vaccineName,
        dueDate: dueDateStr,
        daysRemaining,
        reminderId,
        language: lang,
      });

      if (dispatchRes.success) {
        remindersSent++;
        if (dispatchRes.messageId) {
          await query(
            `UPDATE vaccine_reminders SET telegram_message_id = $1 WHERE id = $2`,
            [dispatchRes.messageId, reminderId]
          );
        }
      }
    }

    // 2. Birthday Celebrations
    const birthdaysRes = await query(`
      SELECT 
        c.id as child_id,
        c.name as child_name,
        c.name_kh as child_name_kh,
        c.birth_date,
        p.telegram_id,
        p.telegram_chat_id,
        p.bot_connected,
        p.preferred_language
      FROM children c
      JOIN parents p ON c.parent_id = p.id
      WHERE EXTRACT(MONTH FROM c.birth_date) = EXTRACT(MONTH FROM CURRENT_DATE)
        AND EXTRACT(DAY FROM c.birth_date) = EXTRACT(DAY FROM CURRENT_DATE)
        AND c.birth_date < CURRENT_DATE
        AND (c.last_birthday_greeted_on IS NULL OR c.last_birthday_greeted_on < CURRENT_DATE)
        AND p.telegram_id IS NOT NULL
        AND (p.bot_connected = true OR ${env.DEMO_MODE ? 'true' : 'false'})
    `);

    for (const row of birthdaysRes.rows) {
      const lang = row.preferred_language === 'en' ? 'en' : 'kh';
      const childName = (lang === 'kh' && row.child_name_kh) ? row.child_name_kh : row.child_name;
      const birthDateStr = toIsoDate(row.birth_date);
      const age = calculateAge(birthDateStr);
      const targetTelegramId = Number(row.telegram_chat_id || row.telegram_id);

      const success = await telegramBotService.sendBirthdayGreeting(
        targetTelegramId,
        childName,
        age.years,
        lang
      );

      if (success) {
        birthdaysSent++;
        await query(`UPDATE children SET last_birthday_greeted_on = CURRENT_DATE WHERE id = $1`, [row.child_id]);
      }
    }

    console.log(`✅ Daily reminder worker finished. Sent ${remindersSent} reminders (${remindersSkippedAlreadySent} already sent today, ${unconnectedParentsCount} unconnected) and ${birthdaysSent} birthday cards.`);
  } catch (err) {
    console.error('Error during KOMA notification worker:', err);
  }

  return { remindersSent, remindersSkippedAlreadySent, unconnectedParentsCount, birthdaysSent };
}

export function startCronWorker() {
  // Schedule every day at 08:00 AM UTC+7 (01:00 AM UTC)
  cron.schedule(
    `0 ${DAILY_RUN_HOUR} * * *`,
    async () => {
      await executeReminderCron();
    },
    {
      timezone: DAILY_RUN_TIMEZONE,
    }
  );
  console.log('📅 KOMA Daily Telegram Notification Worker scheduled for 08:00 AM (Indochina Time UTC+7).');

  // node-cron never replays a missed run, and a Free Render instance can be asleep or restarting at 08:00.
  // Catching up on start is safe because a second run on the same day skips everything already sent.
  if (isPastDailyRunTime()) {
    console.log("📅 Started after today's 08:00 run time; catching up on today's reminders.");
    void executeReminderCron();
  }
}
