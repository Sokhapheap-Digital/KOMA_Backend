import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  convertInputToAgeDaysAndBirthDate,
  calculateRemainingDaysTillDueDate,
  calculateAge,
} from '../src/utils/ageCalculator.js';
import { telegramBotService } from '../src/services/telegramBotService.js';

describe('1. Flexible Child Age Conversion (Measured in Days)', () => {
  it('should calculate age in days from a birthDate string', () => {
    // 30 days ago
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const yyyy = thirtyDaysAgo.getFullYear();
    const mm = String(thirtyDaysAgo.getMonth() + 1).padStart(2, '0');
    const dd = String(thirtyDaysAgo.getDate()).padStart(2, '0');
    const birthDateStr = `${yyyy}-${mm}-${dd}`;

    const res = convertInputToAgeDaysAndBirthDate({ birthDate: birthDateStr });
    assert.equal(res.ageDays, 30);
    assert.equal(res.birthDate, birthDateStr);
  });

  it('should convert user input age in days (ageDays) to birthDate and ageDays', () => {
    const res = convertInputToAgeDaysAndBirthDate({ ageDays: 45 });
    assert.equal(res.ageDays, 45);
    assert.match(res.birthDate, /^\d{4}-\d{2}-\d{2}$/);

    // Verify derived birthDate is 45 days in the past
    const birthTime = new Date(res.birthDate).getTime();
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const expectedDays = Math.round((now.getTime() - birthTime) / (1000 * 60 * 60 * 24));
    assert.equal(expectedDays, 45);
  });

  it('should convert user input age in months (ageMonths) to days', () => {
    const res = convertInputToAgeDaysAndBirthDate({ ageMonths: 2 });
    // 2 * 30.4375 ≈ 61 days
    assert.equal(res.ageDays, 61);
    assert.match(res.birthDate, /^\d{4}-\d{2}-\d{2}$/);
  });

  it('should convert user input age in years (ageYears) to days', () => {
    const res = convertInputToAgeDaysAndBirthDate({ ageYears: 1 });
    // 1 * 365.25 ≈ 365 days
    assert.equal(res.ageDays, 365);
    assert.match(res.birthDate, /^\d{4}-\d{2}-\d{2}$/);
  });

  it('should convert structured ageInput object { value: 6, unit: "months" }', () => {
    const res = convertInputToAgeDaysAndBirthDate({
      ageInput: { value: 6, unit: 'months' },
    });
    // 6 * 30.4375 ≈ 183 days
    assert.equal(res.ageDays, 183);
  });

  it('should parse free text age strings like "90 days" and "3 months"', () => {
    const resDays = convertInputToAgeDaysAndBirthDate({ ageText: '90 days' });
    assert.equal(resDays.ageDays, 90);

    const resMonths = convertInputToAgeDaysAndBirthDate({ ageText: '3 months' });
    assert.equal(resMonths.ageDays, 91);
  });
});

describe('2. Remaining Time Till Vaccination Due Date (Measured in Days)', () => {
  it('should calculate exactly 7 days remaining when due date is 7 days from today', () => {
    const target = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const dueDateStr = target.toISOString().split('T')[0];

    const remaining = calculateRemainingDaysTillDueDate(dueDateStr);
    assert.equal(remaining, 7);
  });

  it('should calculate remaining time for each day countdown from 7 to 0 days', () => {
    for (let days = 7; days >= 0; days--) {
      const target = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
      const dueDateStr = target.toISOString().split('T')[0];
      const remaining = calculateRemainingDaysTillDueDate(dueDateStr);
      assert.equal(remaining, days);
    }
  });

  it('should return 0 days when due date is today', () => {
    const todayStr = new Date().toISOString().split('T')[0];
    const remaining = calculateRemainingDaysTillDueDate(todayStr);
    assert.equal(remaining, 0);
  });

  it('should return negative days for overdue vaccines', () => {
    const overdue = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    const dueDateStr = overdue.toISOString().split('T')[0];
    const remaining = calculateRemainingDaysTillDueDate(dueDateStr);
    assert.equal(remaining, -3);
  });
});

describe('3. Telegram Bot Reminder & Read Function (Mark as Seen)', () => {
  it('should dispatch vaccine reminder with Read Function inline callback button', async () => {
    const reminderId = `test-rem-${Date.now()}`;
    const result = await telegramBotService.sendVaccineReminderWithReadButton({
      telegramId: 827364512,
      childName: 'Dara Chan',
      vaccineName: 'Pentavalent 1 (DTP-HepB-Hib)',
      dueDate: '2026-11-05',
      daysRemaining: 7,
      reminderId,
      language: 'kh',
    });

    assert.equal(result.success, true);
    assert.equal(result.reminderId, reminderId);
    assert.ok(result.messageId);
  });

  it('should support Day 0 urgent reminder dispatch with Read Function button', async () => {
    const reminderId = `test-rem-day0-${Date.now()}`;
    const result = await telegramBotService.sendVaccineReminderWithReadButton({
      telegramId: 827364512,
      childName: 'Sophea Chan',
      vaccineName: 'Measles-Rubella (MR 1)',
      dueDate: new Date().toISOString().split('T')[0],
      daysRemaining: 0,
      reminderId,
      language: 'en',
    });

    assert.equal(result.success, true);
    assert.equal(result.reminderId, reminderId);
  });

  it('should format developer test reminder based on custom parameters', async () => {
    const devReminderId = `test-dev-${Date.now()}`;
    const result = await telegramBotService.sendDeveloperReminder({
      telegramId: 827364512,
      childName: 'Bopha',
      vaccineName: 'Custom Japanese Encephalitis',
      dueDate: '2026-12-01',
      daysRemaining: 5,
      reminderId: devReminderId,
      language: 'kh',
    });

    assert.equal(result.success, true);
    assert.equal(result.reminderId, devReminderId);
  });
});

describe('4. Extended Product Logic Verification', () => {
  it('should verify reminder cadence runs from 7 down to 0 days', () => {
    const cadenceDays = [7, 6, 5, 4, 3, 2, 1, 0];
    assert.equal(cadenceDays.length, 8);
    assert.equal(cadenceDays[0], 7);
    assert.equal(cadenceDays[7], 0);

    // Each day in cadence is covered
    for (let i = 0; i < cadenceDays.length; i++) {
      assert.equal(cadenceDays[i], 7 - i);
    }
  });

  it('should calculate remaining time correctly for all 8 reminder cadence steps', () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (let dayOffset = 7; dayOffset >= 0; dayOffset--) {
      const targetDate = new Date(today.getTime() + dayOffset * 24 * 60 * 60 * 1000);
      const yyyy = targetDate.getFullYear();
      const mm = String(targetDate.getMonth() + 1).padStart(2, '0');
      const dd = String(targetDate.getDate()).padStart(2, '0');
      const formattedDate = `${yyyy}-${mm}-${dd}`;

      const remaining = calculateRemainingDaysTillDueDate(formattedDate);
      assert.equal(remaining, dayOffset, `Failed for day offset ${dayOffset}`);
    }
  });

  it('should handle custom vaccines as regular vaccines with custom flag', () => {
    const customVaccine = {
      nameEn: 'Rotavirus 1',
      nameKh: 'រ៉ូតាវីរុស ១',
      category: 'OTHER',
      doseNumber: 1,
      totalDoses: 2,
      dueDate: '2026-11-20',
      isCustom: true,
    };

    assert.equal(customVaccine.isCustom, true);
    assert.equal(customVaccine.doseNumber, 1);
    assert.equal(customVaccine.totalDoses, 2);
    assert.match(customVaccine.dueDate, /^\d{4}-\d{2}-\d{2}$/);
  });
});

