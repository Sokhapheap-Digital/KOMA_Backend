import { env } from '../config/env.js';

class TelegramBotService {
  private lastChatSendTimes = new Map<number, number>();
  private globalSendTimes: number[] = [];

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
    parseMode: 'HTML' | 'MarkdownV2' = 'HTML'
  ): Promise<boolean> {
    if (!env.TELEGRAM_BOT_TOKEN || env.TELEGRAM_BOT_TOKEN.startsWith('123456')) {
      console.log(`[DEMO/MOCK TELEGRAM] Send to chat ${chatId}:\n${text}`);
      return true;
    }

    await this.rateLimitGuard(chatId);

    const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
    const payload = {
      chat_id: chatId,
      text,
      parse_mode: parseMode,
      disable_web_page_preview: true,
    };

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.status === 200) {
        return true;
      }

      if (res.status === 429) {
        const body: any = await res.json();
        const retryAfter = body?.parameters?.retry_after || 2;
        console.warn(`Telegram rate limited (429). Retrying after ${retryAfter}s...`);
        await new Promise((r) => setTimeout(r, retryAfter * 1000));
        return this.sendMessage(chatId, text, parseMode);
      }

      const errText = await res.text();
      console.error(`Telegram sendMessage failed (${res.status}): ${errText}`);
      return false;
    } catch (err) {
      console.error('Error dispatching Telegram message:', err);
      return false;
    }
  }

  public async sendVaccineReminder(
    telegramId: number,
    childName: string,
    vaccineName: string,
    dueDate: string,
    daysRemaining: number,
    language: 'en' | 'kh' = 'kh'
  ): Promise<boolean> {
    let message = '';
    if (language === 'kh') {
      if (daysRemaining === 0) {
        message = `🚨 <b>ការរំលឹកបន្ទាន់ពី KOMA!</b>\n\nកូនសម្លាញ់ <b>${childName}</b> ត្រូវដល់ថ្ងៃចាក់វ៉ាក់សាំង <b>${vaccineName}</b> <b>ថ្ងៃនេះ (${dueDate})</b> ហើយ!\n\nសូមអញ្ជើញទៅកាន់មន្ទីរពេទ្យ ឬមណ្ឌលសុខភាពដែលនៅជិតលោកអ្នកបំផុត។ 🏥💙`;
      } else {
        message = `🔔 <b>ការរំលឹកវ៉ាក់សាំងពី KOMA</b>\n\nកូនសម្លាញ់ <b>${childName}</b> នឹងត្រូវទទួលថ្នាំបង្ការ <b>${vaccineName}</b> នៅថ្ងៃទី <b>${dueDate}</b> (នៅសល់ <b>${daysRemaining} ថ្ងៃទៀត</b>)។\n\nសូមត្រៀមសៀវភៅសុខភាព និងពិនិត្យកាលវិភាគក្នុងកម្មវិធី KOMA! ✨`;
      }
    } else {
      if (daysRemaining === 0) {
        message = `🚨 <b>Urgent Vaccine Alert from KOMA!</b>\n\nYour child <b>${childName}</b> is due for <b>${vaccineName}</b> <b>TODAY (${dueDate})</b>!\n\nPlease visit your local health center or pediatric hospital. 🏥💙`;
      } else {
        message = `🔔 <b>Vaccine Reminder from KOMA</b>\n\nYour child <b>${childName}</b> is scheduled for <b>${vaccineName}</b> on <b>${dueDate}</b> (in <b>${daysRemaining} days</b>).\n\nPlease keep your health booklet ready and check the KOMA app! ✨`;
      }
    }

    return this.sendMessage(telegramId, message);
  }

  public async sendBirthdayGreeting(
    telegramId: number,
    childName: string,
    yearsOld: number,
    language: 'en' | 'kh' = 'kh'
  ): Promise<boolean> {
    let message = '';
    if (language === 'kh') {
      message = `🎂🎈 <b>រីករាយថ្ងៃខួបកំណើត ${yearsOld > 0 ? `គម្រប់ ${yearsOld} ឆ្នាំ` : ''}!</b>\n\nសូមជូនពរឱ្យកូនសម្លាញ់ <b>${childName}</b> មានសុខភាពល្អបរិបូរណ៍ ប្រាជ្ញាឈ្លាសវៃ និងសុភមង្គលជានិច្ច ពីក្រុមការងារ KOMA! 💖👶🎉`;
    } else {
      message = `🎂🎈 <b>Happy Birthday ${yearsOld > 0 ? `(${yearsOld} Years Old)` : ''}!</b>\n\nWishing sweet <b>${childName}</b> vibrant health, wisdom, and endless happiness from the KOMA team! 💖👶🎉`;
    }

    return this.sendMessage(telegramId, message);
  }
}

export const telegramBotService = new TelegramBotService();
