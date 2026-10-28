import { env } from '../config/env.js';
import { query } from '../db/index.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Messages use parse_mode HTML; unescaped <, > or & in a name makes Telegram reject the whole message. */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export interface DeveloperReminderParams {
  telegramId: number;
  childName: string;
  vaccineName: string;
  dueDate: string;
  daysRemaining: number;
  reminderId?: string;
  language?: 'en' | 'kh';
  customMessage?: string;
}

export interface SendReminderResult {
  success: boolean;
  messageId?: number;
  reminderId?: string;
  error?: string;
}

class TelegramBotService {
  private lastChatSendTimes = new Map<number, number>();
  private globalSendTimes: number[] = [];
  private isPolling = false;
  private lastUpdateId = 0;
  private pollAbortController: AbortController | null = null;

  private async rateLimitGuard(chatId: number): Promise<void> {
    const now = Date.now();

    // Global quota: max 28 per second
    this.globalSendTimes = this.globalSendTimes.filter((t) => now - t < 1000);
    if (this.globalSendTimes.length >= 28) {
      const waitTime = 1000 - (now - this.globalSendTimes[0]);
      await new Promise((r) => setTimeout(r, waitTime));
    }

    // Per chat quota: max 1 per second
    const lastChatTime = this.lastChatSendTimes.get(chatId) || 0;
    if (now - lastChatTime < 1000) {
      const waitTime = 1000 - (now - lastChatTime);
      await new Promise((r) => setTimeout(r, waitTime));
    }

    const currentNow = Date.now();
    this.lastChatSendTimes.set(chatId, currentNow);
    this.globalSendTimes.push(currentNow);
  }

  public async sendMessage(
    chatId: number,
    text: string,
    parseMode: 'HTML' | 'MarkdownV2' = 'HTML',
    replyMarkup?: any
  ): Promise<{ success: boolean; messageId?: number; error?: string }> {
    if (
      !env.TELEGRAM_BOT_TOKEN ||
      env.TELEGRAM_BOT_TOKEN.startsWith('123456') ||
      process.env.NODE_ENV === 'test'
    ) {
      console.log(`[DEMO/MOCK TELEGRAM] Send to chat ${chatId}:\n${text}\nMarkup:`, replyMarkup);
      return { success: true, messageId: Math.floor(Math.random() * 100000) };
    }

    await this.rateLimitGuard(chatId);

    const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
    const payload: any = {
      chat_id: chatId,
      text,
      parse_mode: parseMode,
      disable_web_page_preview: true,
    };

    if (replyMarkup) {
      payload.reply_markup = replyMarkup;
    }

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const body: any = await res.json();

      if (res.status === 200 && body.ok) {
        return { success: true, messageId: body.result?.message_id };
      }

      if (res.status === 429) {
        const retryAfter = body?.parameters?.retry_after || 2;
        console.warn(`Telegram rate limited (429). Retrying after ${retryAfter}s...`);
        await new Promise((r) => setTimeout(r, retryAfter * 1000));
        return this.sendMessage(chatId, text, parseMode, replyMarkup);
      }

      console.error(`Telegram sendMessage failed (${res.status}):`, body?.description || 'Unknown error');
      return { success: false, error: body?.description || `HTTP ${res.status}` };
    } catch (err: any) {
      console.error('Error dispatching Telegram message:', err);
      return { success: false, error: err?.message || 'Network error' };
    }
  }

  /**
   * Answers a Telegram callback query when user clicks an inline button.
   */
  public async answerCallbackQuery(
    callbackQueryId: string,
    text?: string,
    showAlert: boolean = false
  ): Promise<boolean> {
    if (
      !env.TELEGRAM_BOT_TOKEN ||
      env.TELEGRAM_BOT_TOKEN.startsWith('123456') ||
      process.env.NODE_ENV === 'test'
    ) {
      return true;
    }

    try {
      const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/answerCallbackQuery`;
      await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          callback_query_id: callbackQueryId,
          text,
          show_alert: showAlert,
        }),
      });
      return true;
    } catch (err) {
      console.error('Error answering callback query:', err);
      return false;
    }
  }

  /**
   * Updates an existing message's reply markup (e.g. to change button to 'Seen').
   */
  public async editMessageReplyMarkup(
    chatId: number,
    messageId: number,
    replyMarkup: any
  ): Promise<boolean> {
    if (
      !env.TELEGRAM_BOT_TOKEN ||
      env.TELEGRAM_BOT_TOKEN.startsWith('123456') ||
      process.env.NODE_ENV === 'test'
    ) {
      return true;
    }

    try {
      const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/editMessageReplyMarkup`;
      await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          message_id: messageId,
          reply_markup: replyMarkup,
        }),
      });
      return true;
    } catch (err) {
      console.error('Error editing message reply markup:', err);
      return false;
    }
  }

  /**
   * Dispatches a vaccine reminder with an inline 'Read/Seen' button and browser fallback.
   * Reminders run from 7 days down to 0 days before the Vaccination Due Date.
   */
  public async sendVaccineReminderWithReadButton(params: {
    telegramId: number;
    childName: string;
    vaccineName: string;
    dueDate: string;
    daysRemaining: number;
    reminderId: string;
    language?: 'en' | 'kh';
  }): Promise<SendReminderResult> {
    const { telegramId, daysRemaining, reminderId } = params;
    const childName = escapeHtml(params.childName);
    const vaccineName = escapeHtml(params.vaccineName);
    const dueDate = escapeHtml(params.dueDate);
    const language = params.language || 'kh';

    let message = '';
    let readButtonText = '';

    if (language === 'kh') {
      readButtonText = '👁️ ខ្ញុំបានឃើញការរំលឹកនេះ / Mark as Seen';
      if (daysRemaining === 0) {
        message = `🚨 <b>ការរំលឹកបន្ទាន់ពី KOMA!</b>\n\n` +
          `កូនសម្លាញ់ <b>${childName}</b> ត្រូវដល់ថ្ងៃចាក់វ៉ាក់សាំង <b>${vaccineName}</b> <b>ថ្ងៃនេះ (${dueDate})</b> ហើយ!\n\n` +
          `🏥 សូមអញ្ជើញទៅកាន់មន្ទីរពេទ្យ ឬមណ្ឌលសុខភាពដែលនៅជិតលោកអ្នកបំផុត។\n\n` +
          `<i>សូមចុចប៊ូតុងខាងក្រោមដើម្បីបញ្ជាក់ថាអ្នកបានអានសេចក្តីជូនដំណឹងនេះ៖</i>`;
      } else if (daysRemaining === 1) {
        message = `⚠️ <b>ការរំលឹកកាលវិភាគវ៉ាក់សាំងពី KOMA (នៅសល់ ១ ថ្ងៃ)</b>\n\n` +
          `កូនសម្លាញ់ <b>${childName}</b> នឹងត្រូវទទួលថ្នាំបង្ការ <b>${vaccineName}</b> នៅ <b>ថ្ងៃស្អែក (${dueDate})</b>។\n\n` +
          `✨ សូមត្រៀមសៀវភៅសុខភាពកុមារឱ្យបានរួចរាល់!`;
      } else {
        message = `🔔 <b>ការរំលឹកកាលវិភាគវ៉ាក់សាំងពី KOMA</b>\n\n` +
          `កូនសម្លាញ់ <b>${childName}</b> នឹងត្រូវទទួលថ្នាំបង្ការ <b>${vaccineName}</b> នៅថ្ងៃទី <b>${dueDate}</b> (នៅសល់ <b>${daysRemaining} ថ្ងៃទៀត</b>)។\n\n` +
          `✨ សូមត្រៀមសៀវភៅសុខភាព និងពិនិត្យកាលវិភាគក្នុងកម្មវិធី KOMA!`;
      }
    } else {
      readButtonText = '👁️ Mark as Seen / Read';
      if (daysRemaining === 0) {
        message = `🚨 <b>Urgent Vaccine Alert from KOMA!</b>\n\n` +
          `Your child <b>${childName}</b> is due for <b>${vaccineName}</b> <b>TODAY (${dueDate})</b>!\n\n` +
          `🏥 Please visit your local health center or pediatric hospital.\n\n` +
          `<i>Tap below to confirm you have seen this reminder:</i>`;
      } else if (daysRemaining === 1) {
        message = `⚠️ <b>Vaccine Reminder from KOMA (1 Day Left)</b>\n\n` +
          `Your child <b>${childName}</b> is scheduled for <b>${vaccineName}</b> <b>TOMORROW (${dueDate})</b>.\n\n` +
          `✨ Please keep your health booklet ready!`;
      } else {
        message = `🔔 <b>Vaccine Reminder from KOMA</b>\n\n` +
          `Your child <b>${childName}</b> is scheduled for <b>${vaccineName}</b> on <b>${dueDate}</b> (in <b>${daysRemaining} days</b>).\n\n` +
          `✨ Please keep your health booklet ready and check the KOMA app!`;
      }
    }

    const inlineKeyboard = {
      inline_keyboard: [
        [
          {
            text: readButtonText,
            callback_data: `read_reminder:${reminderId}`,
          },
        ],
      ],
    };

    const sendRes = await this.sendMessage(telegramId, message, 'HTML', inlineKeyboard);
    return {
      success: sendRes.success,
      messageId: sendRes.messageId,
      reminderId,
      error: sendRes.error,
    };
  }

  /**
   * Backwards-compatible reminder method.
   */
  public async sendVaccineReminder(
    telegramId: number,
    childName: string,
    vaccineName: string,
    dueDate: string,
    daysRemaining: number,
    language: 'en' | 'kh' = 'kh'
  ): Promise<boolean> {
    const res = await this.sendVaccineReminderWithReadButton({
      telegramId,
      childName,
      vaccineName,
      dueDate,
      daysRemaining,
      reminderId: `legacy-${Date.now()}`,
      language,
    });
    return res.success;
  }

  /**
   * Developer Function: Allows developers/admins to test-send a reminder to any parent Telegram
   * based on explicit parameters.
   */
  public async sendDeveloperReminder(
    params: DeveloperReminderParams
  ): Promise<SendReminderResult> {
    const {
      telegramId,
      childName,
      vaccineName,
      dueDate,
      daysRemaining,
      reminderId,
      language = 'kh',
      customMessage,
    } = params;

    const assignedReminderId = reminderId || `dev-${Date.now()}`;

    if (customMessage) {
      const inlineKeyboard = {
        inline_keyboard: [
          [
            {
              text: '👁️ Mark as Seen / បានឃើញ',
              callback_data: `read_reminder:${assignedReminderId}`,
            },
          ],
        ],
      };
      const sendRes = await this.sendMessage(telegramId, customMessage, 'HTML', inlineKeyboard);
      return {
        success: sendRes.success,
        messageId: sendRes.messageId,
        reminderId: assignedReminderId,
        error: sendRes.error,
      };
    }

    return this.sendVaccineReminderWithReadButton({
      telegramId,
      childName,
      vaccineName,
      dueDate,
      daysRemaining,
      reminderId: assignedReminderId,
      language,
    });
  }

  /**
   * Read Function: Marks a reminder entry as seen/read in the database.
   */
  public async markReminderAsRead(reminderId: string, parentId?: string): Promise<{ success: boolean; reminder?: any }> {
    if (!UUID_PATTERN.test(reminderId)) {
      return { success: false };
    }
    try {
      const res = parentId
        ? await query(
            `UPDATE vaccine_reminders
             SET is_read = true,
                 read_at = COALESCE(read_at, NOW())
             WHERE id = $1 AND parent_id = $2
             RETURNING *`,
            [reminderId, parentId]
          )
        : await query(
            `UPDATE vaccine_reminders
             SET is_read = true,
                 read_at = COALESCE(read_at, NOW())
             WHERE id = $1
             RETURNING *`,
            [reminderId]
          );

      if (res.rows.length === 0) {
        return { success: false };
      }

      return { success: true, reminder: res.rows[0] };
    } catch (err) {
      console.error('Error marking reminder as read:', err);
      return { success: false };
    }
  }

  /**
   * Connectivity Status Function:
   * When user contacts bot for the first time (/start or any message),
   * record connectivity status in the database and reply confirming establishment.
   */
  public async recordUserConnectivity(
    telegramId: number,
    chatId: number,
    username?: string,
    firstName?: string,
    lastName?: string,
    isStartCommand: boolean = false
  ): Promise<boolean> {
    try {
      const fullName = [firstName, lastName].filter(Boolean).join(' ') || `Parent ${telegramId}`;

      const previous = await query(`SELECT bot_connected FROM parents WHERE telegram_id = $1`, [telegramId]);
      const wasConnected = Boolean(previous.rows[0]?.bot_connected);

      // Update parent record if exists, or insert new row with bot_connected = true
      const upsertRes = await query(
        `INSERT INTO parents (telegram_id, telegram_username, telegram_chat_id, name, bot_connected, bot_connected_at)
         VALUES ($1, $2, $3, $4, true, NOW())
         ON CONFLICT (telegram_id) DO UPDATE 
         SET bot_connected = true,
             bot_connected_at = CASE WHEN parents.bot_connected THEN parents.bot_connected_at ELSE NOW() END,
             telegram_chat_id = EXCLUDED.telegram_chat_id,
             telegram_username = COALESCE(EXCLUDED.telegram_username, parents.telegram_username),
             last_interaction_at = NOW(),
             updated_at = NOW()
         RETURNING *`,
        [telegramId, username || null, chatId, fullName]
      );

      const parent = upsertRes.rows[0];
      const lang = parent?.preferred_language || 'kh';

      if (wasConnected && !isStartCommand) {
        return true;
      }

      // Send confirmation message to Telegram user that connectivity is established
      let greeting = '';
      if (lang === 'kh') {
        greeting = `🤝 <b>ការតភ្ជាប់បានជោគជ័យ!</b>\n\n` +
          `ជំរាបសួរ <b>${escapeHtml(parent.name_kh || parent.name)}</b>!\n` +
          `ការតភ្ជាប់រវាងតេឡេក្រាមបូត KOMA និងគណនីរបស់អ្នកត្រូវបានបង្កើតឡើងដោយជោគជ័យ។ ✨\n\n` +
          `ចាប់ពីពេលនេះតទៅ ប្រព័ន្ធ KOMA នឹងផ្ញើសេចក្តីរំលឹកកាលវិភាគវ៉ាក់សាំងកូនៗរបស់អ្នក ` +
          `(ចាប់ពី ៧ ថ្ងៃមុន រហូតដល់ថ្ងៃកំណត់) ដោយផ្ទាល់តាមរយៈបូតនេះ។ 🏥👶`;
      } else {
        greeting = `🤝 <b>Connectivity Established!</b>\n\n` +
          `Hello <b>${escapeHtml(parent.name)}</b>!\n` +
          `The connection between KOMA Telegram Bot and your account has been successfully established. ✨\n\n` +
          `KOMA will now dispatch timely vaccination schedule reminders for your children ` +
          `(starting 7 days before due date down to 0 days) directly to you right here! 🏥👶`;
      }

      await this.sendMessage(chatId, greeting);
      console.log(`✅ Established bot connectivity for parent telegram_id: ${telegramId} (chatId: ${chatId})`);
      return true;
    } catch (err) {
      console.error('Error recording Telegram bot connectivity:', err);
      return false;
    }
  }

  /**
   * Processes an incoming Telegram update (from Webhook or Long Polling).
   */
  public async handleUpdate(update: any): Promise<void> {
    if (!update) return;

    // 1. Handle callback_query (Read Function clicked)
    if (update.callback_query) {
      const cq = update.callback_query;
      const data: string = cq.data || '';
      const chatId = cq.message?.chat?.id;
      const messageId = cq.message?.message_id;

      if (data.startsWith('read_reminder:')) {
        const reminderId = data.replace('read_reminder:', '');
        const markRes = await this.markReminderAsRead(reminderId);

        await this.answerCallbackQuery(
          cq.id,
          markRes.success
            ? '✅ បានកត់សម្គាល់ថាអ្នកបានឃើញរួចរាល់! / Marked as seen!'
            : '✅ បានកត់សម្គាល់! / Acknowledged!',
          false
        );

        // Edit message inline keyboard to reflect read state
        if (chatId && messageId) {
          const nowStr = new Date().toLocaleTimeString('km-KH', { hour: '2-digit', minute: '2-digit' });
          await this.editMessageReplyMarkup(chatId, messageId, {
            inline_keyboard: [
              [
                {
                  text: `✅ បានឃើញរួចរាល់ (${nowStr}) / Seen`,
                  callback_data: `already_read:${reminderId}`,
                },
              ],
            ],
          });
        }
      } else if (data.startsWith('already_read:')) {
        await this.answerCallbackQuery(cq.id, 'ការរំលឹកនេះត្រូវបានកត់ត្រាថាបានឃើញរួចហើយ។ / Already marked as seen.');
      }
      return;
    }

    // 2. Handle incoming message (e.g. /start command or any first contact)
    if (update.message) {
      const msg = update.message;
      const chatId = msg.chat?.id;
      const telegramId = msg.from?.id;
      const username = msg.from?.username;
      const firstName = msg.from?.first_name;
      const lastName = msg.from?.last_name;
      const isStartCommand = typeof msg.text === 'string' && msg.text.trim().startsWith('/start');

      // Only private chats identify the parent; group messages must not overwrite telegram_chat_id.
      if (telegramId && chatId && msg.chat?.type === 'private') {
        await this.recordUserConnectivity(telegramId, chatId, username, firstName, lastName, isStartCommand);
      }
    }
  }

  /**
   * Starts background long-polling for incoming updates when running server.
   */
  public startPolling(): void {
    if (this.isPolling) return;
    if (
      !env.TELEGRAM_BOT_TOKEN ||
      env.TELEGRAM_BOT_TOKEN.startsWith('123456') ||
      process.env.NODE_ENV === 'test'
    ) {
      console.log('🤖 Telegram bot in mock/test mode. Polling skipped.');
      return;
    }

    this.isPolling = true;
    this.pollAbortController = new AbortController();
    console.log(`🤖 KOMA Telegram Bot Poller active for @${env.TELEGRAM_BOT_USERNAME}...`);

    (async () => {
      while (this.isPolling) {
        try {
          const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/getUpdates?offset=${this.lastUpdateId + 1}&timeout=20`;
          const res = await fetch(url, { signal: this.pollAbortController?.signal });
          if (res.ok) {
            const data: any = await res.json();
            if (data.ok && Array.isArray(data.result)) {
              for (const update of data.result) {
                this.lastUpdateId = Math.max(this.lastUpdateId, update.update_id);
                await this.handleUpdate(update);
              }
            }
          } else {
            // Back off on non-200
            await new Promise((r) => setTimeout(r, 5000));
          }
        } catch (err: any) {
          if (err.name === 'AbortError') break;
          // Wait before retry on network error
          await new Promise((r) => setTimeout(r, 5000));
        }
      }
    })();
  }

  public stopPolling(): void {
    this.isPolling = false;
    if (this.pollAbortController) {
      this.pollAbortController.abort();
      this.pollAbortController = null;
    }
  }

  public async sendBirthdayGreeting(
    telegramId: number,
    childName: string,
    yearsOld: number,
    language: 'en' | 'kh' = 'kh'
  ): Promise<boolean> {
    let message = '';
    if (language === 'kh') {
      message = `🎂🎈 <b>រីករាយថ្ងៃខួបកំណើត ${yearsOld > 0 ? `គម្រប់ ${yearsOld} ឆ្នាំ` : ''}!</b>\n\n` +
        `សូមជូនពរឱ្យកូនសម្លាញ់ <b>${escapeHtml(childName)}</b> មានសុខភាពល្អបរិបូរណ៍ ប្រាជ្ញាឈ្លាសវៃ និងសុភមង្គលជានិច្ច ពីក្រុមការងារ KOMA! 💖👶🎉`;
    } else {
      message = `🎂🎈 <b>Happy Birthday ${yearsOld > 0 ? `(${yearsOld} Years Old)` : ''}!</b>\n\n` +
        `Wishing sweet <b>${escapeHtml(childName)}</b> vibrant health, wisdom, and endless happiness from the KOMA team! 💖👶🎉`;
    }

    const res = await this.sendMessage(telegramId, message);
    return res.success;
  }
}

export const telegramBotService = new TelegramBotService();
