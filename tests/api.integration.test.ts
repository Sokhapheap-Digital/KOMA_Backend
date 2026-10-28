/**
 * End-to-end checks of the HTTP API against a real PostgreSQL database.
 *
 * Runs only when TEST_DATABASE_URL points at a disposable database; it never falls back to
 * DATABASE_URL (which in a developer .env is usually the production Supabase database).
 *   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/koma_test npm test
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { createHash, createHmac } from 'node:crypto';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const BOT_TOKEN = '123456789:INTEGRATION_TEST_TOKEN';
const WEBHOOK_SECRET = 'integration-webhook-secret';
const randomTelegramId = () => 900_000_000 + Math.floor(Math.random() * 90_000_000);
const ADMIN_TELEGRAM_ID = randomTelegramId();
const PHOTO = `data:image/jpeg;base64,${Buffer.alloc(30_000, 7).toString('base64')}`;

if (TEST_DATABASE_URL) {
  process.env.DATABASE_URL = TEST_DATABASE_URL;
  process.env.NODE_ENV = 'test';
  process.env.DEMO_MODE = 'false';
  process.env.TELEGRAM_BOT_TOKEN = BOT_TOKEN;
  process.env.TELEGRAM_WEBHOOK_SECRET = WEBHOOK_SECRET;
  process.env.ADMIN_TELEGRAM_IDS = String(ADMIN_TELEGRAM_ID);
  process.env.UPLOAD_DIR = path.join(os.tmpdir(), 'koma-integration-uploads');
  process.env.CORS_ORIGINS = '*';
}

interface TestParent {
  id: string;
  telegramId: number;
  token: string;
}

function signTelegramLogin(fields: Record<string, string | number | boolean>) {
  const dataCheckString = Object.entries(fields)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  const secretKey = createHash('sha256').update(BOT_TOKEN).digest();
  return { ...fields, hash: createHmac('sha256', secretKey).update(dataCheckString).digest('hex') };
}

// The timeout turns a request that never gets a response (an unhandled rejection in a route) into a failure.
describe('API integration', { skip: !TEST_DATABASE_URL && 'set TEST_DATABASE_URL to a disposable database', timeout: 60_000 }, () => {
  let request: any;
  let app: any;
  let query: (text: string, params?: any[]) => Promise<any>;
  let signAccessToken: (user: any) => string;
  let executeReminderCron: () => Promise<any>;
  let botUsername: string;
  let pool: any;

  let parentA: TestParent;
  let parentB: TestParent;
  let admin: TestParent;

  const api = () => request(app);
  const auth = (parent: TestParent) => ({ Authorization: `Bearer ${parent.token}` });

  async function createParent(name: string, telegramId = randomTelegramId()): Promise<TestParent> {
    const res = await query(`INSERT INTO parents (telegram_id, name) VALUES ($1, $2) RETURNING id`, [telegramId, name]);
    const id = res.rows[0].id;
    return { id, telegramId, token: signAccessToken({ id, telegramId, preferredLanguage: 'en' }) };
  }

  async function createChild(parent: TestParent, overrides: Record<string, unknown> = {}) {
    const res = await api()
      .post('/api/v1/children')
      .set(auth(parent))
      .send({ name: 'Test Child', gender: 'female', birthDate: '2025-06-15', birthLocation: 'Calmette Hospital', ...overrides });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body;
  }

  before(async () => {
    ({ default: request } = await import('supertest'));
    ({ app } = await import('../src/app.js'));
    const db = await import('../src/db/index.js');
    query = db.query;
    pool = db.pool;
    ({ signAccessToken } = await import('../src/utils/jwt.js'));
    ({ executeReminderCron } = await import('../src/services/cronWorker.js'));
    ({ env: { TELEGRAM_BOT_USERNAME: botUsername } } = await import('../src/config/env.js'));
    const { runMigrations } = await import('../src/db/migrate.js');
    const { seedVaccineTemplates } = await import('../src/db/seed.js');
    await runMigrations();
    await seedVaccineTemplates();

    parentA = await createParent('Parent A');
    parentB = await createParent('Parent B');
    admin = await createParent('Admin', ADMIN_TELEGRAM_ID);
  });

  after(async () => {
    await pool?.end();
  });

  it('answers a malformed id with 400 instead of crashing the process', async () => {
    const res = await api().get('/api/v1/children/child-1730000000').set(auth(parentA));
    assert.equal(res.status, 400);
    const health = await api().get('/health');
    assert.equal(health.status, 200);
  });

  it('creates a child with a blank birth time, an inline photo and completed birth doses', async () => {
    const child = await createChild(parentA, { birthTime: '', photoUrl: PHOTO, hasReceivedBirthVaccines: true });

    assert.equal(child.birthDate, '2025-06-15');
    assert.equal(child.birthTime, '');
    assert.equal(child.photoUrl, PHOTO);
    assert.equal(child.vaccines.length, 16);

    const bcg = child.vaccines.find((v: any) => v.category === 'BCG');
    assert.equal(bcg.isCompleted, true);
    assert.equal(bcg.completedDate, '2025-06-15');
    assert.equal(bcg.hospital, 'Calmette Hospital');

    const penta1 = child.vaccines.find((v: any) => v.nameEn.startsWith('Pentavalent 1'));
    assert.equal(penta1.dueDate, '2025-07-27');
    assert.equal(penta1.isCompleted, false);
  });

  it('moves pending doses and growth ages when the birth date is corrected', async () => {
    const child = await createChild(parentA, { hasReceivedBirthVaccines: true });
    const growth = await api()
      .post(`/api/v1/children/${child.id}/growth`)
      .set(auth(parentA))
      .send({ date: '2025-12-15', weightKg: 7.9, heightCm: 67.5 });
    assert.equal(growth.status, 201);
    assert.equal(growth.body.ageMonths, 6);

    const updated = await api()
      .put(`/api/v1/children/${child.id}`)
      .set(auth(parentA))
      .send({ birthDate: '2025-06-20', birthTime: '', birthLocation: 'Calmette Hospital' });
    assert.equal(updated.status, 200, JSON.stringify(updated.body));

    const penta1 = updated.body.vaccines.find((v: any) => v.nameEn.startsWith('Pentavalent 1'));
    assert.equal(penta1.dueDate, '2025-08-01');
    const bcg = updated.body.vaccines.find((v: any) => v.category === 'BCG');
    assert.equal(bcg.dueDate, '2025-06-15', 'completed doses keep their recorded dates');
    assert.equal(updated.body.growthRecords[0].ageMonths, 5.8);
  });

  it('returns the full vaccine shape from complete, due-date and uncomplete', async () => {
    const child = await createChild(parentA);
    const dose = child.vaccines.find((v: any) => v.nameEn.startsWith('OPV 1'));

    const completed = await api()
      .put(`/api/v1/children/${child.id}/vaccines/${dose.id}/complete`)
      .set(auth(parentA))
      .send({ completedDate: '2025-07-28', hospital: 'Tuol Kouk Health Center' });
    assert.equal(completed.status, 200);
    assert.equal(completed.body.isCompleted, true);
    assert.equal(completed.body.completedDate, '2025-07-28');
    assert.equal(completed.body.recommendedAgeLabelEn, '6 Weeks');

    const moved = await api()
      .put(`/api/v1/children/${child.id}/vaccines/${dose.id}/due-date`)
      .set(auth(parentA))
      .send({ dueDate: '2025-08-03' });
    assert.equal(moved.status, 200);
    assert.equal(moved.body.dueDate, '2025-08-03');
    assert.equal(moved.body.recommendedAgeLabelKh, dose.recommendedAgeLabelKh);

    const reverted = await api().put(`/api/v1/children/${child.id}/vaccines/${dose.id}/uncomplete`).set(auth(parentA));
    assert.equal(reverted.status, 200);
    assert.equal(reverted.body.isCompleted, false);
    assert.equal(reverted.body.doseNumber, 1);
  });

  it('deletes only the targeted custom vaccine and growth record', async () => {
    const child = await createChild(parentA);
    const add = (nameEn: string) =>
      api().post(`/api/v1/children/${child.id}/vaccines/custom`).set(auth(parentA)).send({ nameEn, dueDate: '2025-09-01' });
    const first = await add('Rotavirus 1');
    const second = await add('Rotavirus 2');
    assert.equal(first.status, 201);
    await query(`UPDATE children SET custom_vaccines = custom_vaccines || '[{"nameEn":"Legacy dose"}]'::jsonb WHERE id = $1`, [child.id]);

    const del = await api().delete(`/api/v1/children/${child.id}/vaccines/${first.body.id}`).set(auth(parentA));
    assert.equal(del.status, 200);

    const standardDose = child.vaccines[0];
    const refused = await api().delete(`/api/v1/children/${child.id}/vaccines/${standardDose.id}`).set(auth(parentA));
    assert.equal(refused.status, 400);

    const after = await api().get(`/api/v1/children/${child.id}`).set(auth(parentA));
    const mirrorNames = after.body.customVaccines.map((item: any) => item.nameEn).sort();
    assert.deepEqual(mirrorNames, ['Legacy dose', 'Rotavirus 2']);
    assert.equal(after.body.vaccines.some((v: any) => v.id === first.body.id), false);
    assert.equal(after.body.vaccines.some((v: any) => v.id === second.body.id), true);

    const growth = await api()
      .post(`/api/v1/children/${child.id}/growth`)
      .set(auth(parentA))
      .send({ date: '2025-08-15', weightKg: 5.6, heightCm: 58.4 });
    const removed = await api().delete(`/api/v1/children/${child.id}/growth/${growth.body.id}`).set(auth(parentA));
    assert.equal(removed.status, 200);
  });

  it("does not let one parent read or change another parent's child", async () => {
    const child = await createChild(parentA);
    const read = await api().get(`/api/v1/children/${child.id}`).set(auth(parentB));
    assert.equal(read.status, 404);
    const edit = await api().put(`/api/v1/children/${child.id}`).set(auth(parentB)).send({ name: 'Hijacked' });
    assert.equal(edit.status, 404);
  });

  it('rejects Telegram webhook updates without the secret token', async () => {
    const update = {
      update_id: 1,
      message: { chat: { id: 555_000_111, type: 'private' }, from: { id: parentB.telegramId, first_name: 'B' }, text: 'hi' },
    };

    const forged = await api().post('/api/v1/telegram/webhook').send(update);
    assert.equal(forged.status, 401);
    let row = await query(`SELECT telegram_chat_id, bot_connected FROM parents WHERE id = $1`, [parentB.id]);
    assert.equal(row.rows[0].telegram_chat_id, null);

    const genuine = await api().post('/api/v1/telegram/webhook').set('X-Telegram-Bot-Api-Secret-Token', WEBHOOK_SECRET).send(update);
    assert.equal(genuine.status, 200);
    row = await query(`SELECT telegram_chat_id, bot_connected FROM parents WHERE id = $1`, [parentB.id]);
    assert.equal(Number(row.rows[0].telegram_chat_id), 555_000_111);
    assert.equal(row.rows[0].bot_connected, true);
  });

  it('limits developer reminders and the manual cron trigger', async () => {
    const reminder = { childName: 'Dara', vaccineName: 'OPV 1', dueDate: '2025-07-27', daysRemaining: 3 };

    const toStranger = await api().post('/api/v1/reminders/developer-send').set(auth(parentA)).send({ ...reminder, telegramId: parentB.telegramId });
    assert.equal(toStranger.status, 403);
    const toSelf = await api().post('/api/v1/reminders/developer-send').set(auth(parentA)).send({ ...reminder, telegramId: parentA.telegramId });
    assert.equal(toSelf.status, 200);

    const cronAsParent = await api().post('/api/v1/reminders/trigger-cron').set(auth(parentA));
    assert.equal(cronAsParent.status, 403);
    const cronAsAdmin = await api().post('/api/v1/reminders/trigger-cron').set(auth(admin));
    assert.equal(cronAsAdmin.status, 200);

    const connectivity = await api().get('/api/v1/reminders/connectivity').set(auth(parentA));
    assert.equal(connectivity.body.botUsername, botUsername);
  });

  it('only lets the owning parent mark a reminder as read', async () => {
    const child = await createChild(parentA);
    const dose = child.vaccines[0];
    const inserted = await query(
      `INSERT INTO vaccine_reminders (vaccine_id, child_id, parent_id, days_remaining, due_date)
       VALUES ($1, $2, $3, 3, $4) RETURNING id`,
      [dose.id, child.id, parentA.id, dose.dueDate]
    );
    const reminderId = inserted.rows[0].id;

    const byOther = await api().put(`/api/v1/reminders/${reminderId}/read`).set(auth(parentB));
    assert.equal(byOther.status, 404);
    const byOwner = await api().put(`/api/v1/reminders/${reminderId}/read`).set(auth(parentA));
    assert.equal(byOwner.status, 200);
    const malformed = await api().put('/api/v1/reminders/rem-123/read').set(auth(parentA));
    assert.equal(malformed.status, 404);
  });

  it('verifies Telegram logins over every signed field and keeps a photo set in the app', async () => {
    const telegramId = randomTelegramId();
    const login = (extra: Record<string, string | number | boolean> = {}) =>
      api()
        .post('/api/v1/auth/telegram')
        .send(
          signTelegramLogin({
            id: telegramId,
            first_name: 'Dara',
            username: 'dara_parent',
            photo_url: 'https://t.me/i/userpic/320/dara.jpg',
            auth_date: Math.floor(Date.now() / 1000),
            allows_write_to_pm: true,
            ...extra,
          })
        );

    const first = await login();
    assert.equal(first.status, 200, JSON.stringify(first.body));
    const second = await login();
    assert.equal(second.status, 200, 'two logins in the same second must not collide on refresh_tokens.token');
    assert.notEqual(first.body.refreshToken, second.body.refreshToken);

    const tampered = await api()
      .post('/api/v1/auth/telegram')
      .send({ ...signTelegramLogin({ id: telegramId, first_name: 'Dara', auth_date: Math.floor(Date.now() / 1000) }), first_name: 'Mallory' });
    assert.equal(tampered.status, 401);

    const token = first.body.accessToken;
    const profile = await api().put('/api/v1/parent/profile').set({ Authorization: `Bearer ${token}` }).send({ photoUrl: PHOTO, phone: '012 345 678' });
    assert.equal(profile.status, 200, JSON.stringify(profile.body));
    assert.equal(profile.body.photoUrl, PHOTO);
    assert.equal(typeof profile.body.botConnected, 'boolean');

    const again = await login();
    assert.equal(again.body.parent.photoUrl, PHOTO);

    const refreshed = await api().post('/api/v1/auth/refresh').send({ refreshToken: first.body.refreshToken });
    assert.equal(refreshed.status, 200);
    const reused = await api().post('/api/v1/auth/refresh').send({ refreshToken: first.body.refreshToken });
    assert.equal(reused.status, 401);
  });

  it('keeps demo login disabled unless DEMO_MODE=true', async () => {
    const res = await api().post('/api/v1/auth/demo-login').send({});
    assert.equal(res.status, 403);
  });

  it('greets a birthday once per day and never on the day of birth', async () => {
    const parent = await createParent('Birthday Parent');
    await query(`UPDATE parents SET bot_connected = true, telegram_chat_id = telegram_id WHERE id = $1`, [parent.id]);
    const today: string = (await query(`SELECT CURRENT_DATE::text AS today`)).rows[0].today;
    const yearsBack = today.endsWith('-02-29') ? 4 : 1;
    const oneYearAgo = `${Number(today.slice(0, 4)) - yearsBack}${today.slice(4)}`;

    const birthdayChild = await createChild(parent, { birthDate: oneYearAgo });
    const newborn = await createChild(parent, { birthDate: today });

    const firstRun = await executeReminderCron();
    const secondRun = await executeReminderCron();
    assert.equal(secondRun.birthdaysSent, 0);
    // The newborn's birth doses are due today, so the first run sends them and a same-day rerun
    // (as the startup catch-up does) must not send them again.
    assert.ok(firstRun.remindersSent >= 2, JSON.stringify(firstRun));
    assert.equal(secondRun.remindersSent, 0, JSON.stringify(secondRun));
    assert.ok(secondRun.remindersSkippedAlreadySent >= 2, JSON.stringify(secondRun));

    const greeted = await query(`SELECT id, last_birthday_greeted_on::text AS greeted FROM children WHERE id IN ($1, $2)`, [birthdayChild.id, newborn.id]);
    const byId = Object.fromEntries(greeted.rows.map((r: any) => [r.id, r.greeted]));
    assert.equal(byId[birthdayChild.id], today);
    assert.equal(byId[newborn.id], null);
  });
});
