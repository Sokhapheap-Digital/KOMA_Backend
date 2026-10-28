import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { toIsoDate } from '../src/utils/ageCalculator.js';
import { birthTimeSchema, photoUrlSchema } from '../src/utils/validation.js';
import { computeAgeMonths } from '../src/services/growthService.js';
import { escapeHtml } from '../src/services/telegramBotService.js';
import { isPastDailyRunTime } from '../src/services/cronWorker.js';

describe('isPastDailyRunTime (08:00 Asia/Phnom_Penh, UTC+7)', () => {
  it('is false before 08:00 and from midnight Phnom Penh time', () => {
    assert.equal(isPastDailyRunTime(new Date('2026-10-28T00:59:59Z')), false); // 07:59:59
    assert.equal(isPastDailyRunTime(new Date('2026-10-28T17:00:00Z')), false); // 00:00 next day
  });

  it('is true from 08:00 until 23:59 Phnom Penh time', () => {
    assert.equal(isPastDailyRunTime(new Date('2026-10-28T01:00:00Z')), true); // 08:00
    assert.equal(isPastDailyRunTime(new Date('2026-10-28T16:59:59Z')), true); // 23:59:59
  });
});

describe('toIsoDate', () => {
  it('passes DATE strings through unchanged', () => {
    assert.equal(toIsoDate('2025-06-15'), '2025-06-15');
  });

  it('formats Date objects with local calendar fields (no UTC shift)', () => {
    assert.equal(toIsoDate(new Date(2025, 5, 15)), '2025-06-15');
  });
});

describe('computeAgeMonths', () => {
  it('returns 0 at birth and whole months on the same day of month', () => {
    assert.equal(computeAgeMonths('2025-06-15', '2025-06-15'), 0);
    assert.equal(computeAgeMonths('2025-06-15', '2025-12-15'), 6);
  });

  it('never returns a negative age for measurements before the birth date', () => {
    assert.equal(computeAgeMonths('2025-06-15', '2025-06-01'), 0);
  });
});

describe('escapeHtml (Telegram parse_mode HTML)', () => {
  it('escapes the characters Telegram rejects in HTML messages', () => {
    assert.equal(escapeHtml('Tom & Jerry <3>'), 'Tom &amp; Jerry &lt;3&gt;');
  });

  it('handles null and undefined', () => {
    assert.equal(escapeHtml(undefined), '');
    assert.equal(escapeHtml(null), '');
  });
});

describe('request validation helpers', () => {
  it('accepts an empty or missing birth time', () => {
    assert.equal(birthTimeSchema.safeParse('').success, true);
    assert.equal(birthTimeSchema.safeParse(undefined).success, true);
    assert.equal(birthTimeSchema.safeParse(null).success, true);
    assert.equal(birthTimeSchema.safeParse('08:30').success, true);
    assert.equal(birthTimeSchema.safeParse('8:30am').success, false);
  });

  it('accepts http(s) URLs, image data URLs and empty photo values', () => {
    assert.equal(photoUrlSchema.safeParse('https://example.com/a.jpg').success, true);
    assert.equal(photoUrlSchema.safeParse('data:image/jpeg;base64,/9j/4AAQSkZJRg==').success, true);
    assert.equal(photoUrlSchema.safeParse('').success, true);
    assert.equal(photoUrlSchema.safeParse(null).success, true);
  });

  it('rejects non-image and script URLs', () => {
    assert.equal(photoUrlSchema.safeParse('javascript:alert(1)').success, false);
    assert.equal(photoUrlSchema.safeParse('data:text/html;base64,PGgxPg==').success, false);
  });
});
