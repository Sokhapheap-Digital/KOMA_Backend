# KOMA Backend

REST API for **KOMA**, the Cambodian child health and vaccination companion. It stores parents, children,
the Cambodian MOH national immunization schedule per child, and growth measurements, and it sends
vaccination reminders and birthday wishes through the Telegram bot `@koma_login_bot`.

The web app that uses this API lives in the separate `KOMA` repository (React + Vite, hosted on Cloudflare).
A combined architecture and integration reference for both repositories is kept next to the two repos in
`../KOMA_SYSTEM_REFERENCE.md`.

| | |
|---|---|
| Runtime | Node 20, TypeScript (ESM), Express 4 |
| Database | PostgreSQL (Supabase in production) via `pg` |
| Auth | Telegram Login Widget, verified server-side, then JWT access (15 min) and refresh (30 days) tokens |
| Background work | `node-cron` daily worker at 08:00 Asia/Phnom_Penh and a Telegram long-polling loop |
| Hosting | Render (Docker), `https://koma-backend-xcek.onrender.com` |

## Running locally

1. Install dependencies: `npm install`.
2. Copy `.env.example` to `.env` and point `DATABASE_URL` at a **local** PostgreSQL database.
   The server runs migrations and seeding on every start, so never point a development server at the
   production database. A token starting with `123456` (the example value) makes the Telegram service
   log messages instead of sending them and disables polling.
3. Start the dev server: `npm run dev` (http://localhost:8000, health check at `/health`).

With `DEMO_MODE=true`, `POST /api/v1/auth/demo-login` issues tokens without Telegram, and the developer
playground at `/dashboard` can be used to exercise the API. Demo mode lets anyone sign in as any Telegram
ID, so it must stay off in production.

| Script | What it does |
|---|---|
| `npm run dev` | Start with hot reload (`tsx watch`) |
| `npm run build` | Type-check and compile to `dist/` |
| `npm start` | Run the compiled server |
| `npm test` | Unit tests; API integration tests also run when `TEST_DATABASE_URL` is set |
| `npm run migrate` / `npm run seed` | Run migrations or seed data manually (both also run at startup) |

### Tests

`tests/api.integration.test.ts` drives the real HTTP API against a database. It only runs when
`TEST_DATABASE_URL` points at a disposable database and it never falls back to `DATABASE_URL`:

```bash
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/koma_test npm test
```

CI (`.github/workflows/ci.yml`) runs the build, both test suites against a Postgres service, and a Docker build.

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `NODE_ENV` | prod | `production` hides stack traces and internal error messages, and refuses default JWT secrets |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | prod | 32+ random bytes each (`openssl rand -hex 32`) |
| `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | no | Defaults `15m` and `30d` |
| `TELEGRAM_BOT_TOKEN` | prod | From @BotFather; verifies login signatures and sends messages |
| `TELEGRAM_BOT_USERNAME` | no | Default `koma_login_bot`; returned to the app for deep links |
| `TELEGRAM_WEBHOOK_SECRET` | no | Only if switching from polling to a webhook; the webhook rejects requests without it |
| `ADMIN_TELEGRAM_IDS` | no | Comma-separated Telegram user IDs allowed to trigger the cron and send developer reminders |
| `CORS_ORIGINS` | prod | Comma-separated allowed origins (production: `https://app.komakh.com,https://demo.komakh.com,https://komakh.com`) |
| `DEMO_MODE` | no | `true` enables demo login; default `false` |
| `PORT` | no | Default `8000` |
| `UPLOAD_DIR` | no | Default `./uploads` (container disk, wiped on every Render deploy) |

## API (`/api/v1`)

All endpoints except authentication, reference data and the public reminder link require
`Authorization: Bearer <accessToken>`. Errors are JSON `{ "error": string, "details"?: [{ field, message }] }`;
malformed ids and invalid values return 400, records owned by another parent return 404.

| Method | Path | Notes |
|---|---|---|
| POST | `/auth/telegram` | Body is the Telegram Login Widget payload (every signed field is verified). Returns `accessToken`, `refreshToken`, `parent` |
| POST | `/auth/refresh` | `{ refreshToken }`; rotates both tokens, old refresh token is revoked |
| POST | `/auth/logout` | `{ refreshToken }`; revokes it |
| POST | `/auth/demo-login` | Only when `DEMO_MODE=true` |
| GET / PUT | `/parent/profile` | PUT accepts `name, nameKh, phone, email, address, photoUrl, preferredLanguage`; both return the full profile including `botConnected` |
| PUT | `/parent/pin` | `{ currentPin?, newPin }` (4 to 6 digits) |
| POST | `/parent/pin/verify` | `{ pin }` |
| GET | `/children` | List with `stats` (vaccine counts, next due dose, latest growth); no vaccine or growth arrays |
| POST | `/children` | Creates the child and its 16-dose national schedule; `hasReceivedBirthVaccines` completes BCG and HepB |
| GET | `/children/:childId` | Full child with `vaccines[]` and `growthRecords[]` |
| PUT | `/children/:childId` | Partial update; changing `birthDate` moves pending standard doses and recomputes growth ages |
| DELETE | `/children/:childId` | Cascades to vaccines, growth and reminders |
| GET | `/children/:childId/vaccines?filter=completed\|due\|upcoming` | |
| PUT | `/children/:childId/vaccines/:vaccineId/complete` | `{ completedDate, hospital, lotNumber?, notes? }` |
| PUT | `/children/:childId/vaccines/:vaccineId/uncomplete` | |
| PUT / PATCH | `/children/:childId/vaccines/:vaccineId/due-date` | `{ dueDate }` |
| POST | `/children/:childId/vaccines/custom` | Adds a custom dose (`isCustom: true`) |
| DELETE | `/children/:childId/vaccines/:vaccineId` | Custom doses only; standard doses return 400 |
| GET / POST | `/children/:childId/growth` | POST `{ date, weightKg, heightCm, headCircumferenceCm?, notes? }`; age in months is computed server-side |
| DELETE | `/children/:childId/growth/:growthRecordId` | |
| GET | `/reminders/due` | Overdue doses and doses due within 7 days, with the latest Telegram reminder status |
| PUT / POST | `/reminders/:reminderId/read` | Marks the caller's reminder as seen |
| GET | `/reminders/:reminderId/read` | Public confirmation page linked from Telegram |
| GET | `/reminders/connectivity` | Whether the parent has started the bot, plus `botUsername` |
| POST | `/reminders/developer-send` | Test reminder; only to your own Telegram ID unless admin or demo mode |
| POST | `/reminders/trigger-cron` | Runs the daily worker now; admins or demo mode only |
| POST | `/media/upload` | Multipart `file` (JPEG, PNG or WebP, 5 MB). Files do not survive Render deploys; the app stores photos inline instead |
| GET | `/reference/hospitals`, `/reference/who-growth-standards` | Static reference data |

Other routes: `GET /health`, `GET /dashboard` (developer playground), `GET /api-docs` (Swagger UI, currently
without annotations), `POST /api/v1/telegram/webhook` (requires `X-Telegram-Bot-Api-Secret-Token`).

Value formats: dates are `YYYY-MM-DD` strings, `birthTime` is `HH:mm` or empty, `photoUrl` is an http(s) URL,
a base64 image data URL (up to about 1.1 MB of image data) or empty, `colorTheme` is `#RRGGBB`.

## Data model

Created and upgraded by `src/db/migrate.ts`, which is idempotent and runs at every start.

- `parents`: one row per Telegram user (`telegram_id` unique); `bot_connected` and `telegram_chat_id` are set
  when the parent messages the bot in a private chat.
- `refresh_tokens`: issued refresh tokens with revocation flags.
- `children`: belongs to a parent; `custom_vaccines` is a JSONB mirror of custom doses (`child_vaccines` is the
  source of truth); `last_birthday_greeted_on` prevents duplicate birthday messages.
- `vaccine_templates`: the 16 national schedule doses with day offsets from birth (seeded from
  `src/data/cambodiaVaccineSchedule.ts`).
- `child_vaccines`: one row per dose per child (`is_custom` for parent-added doses).
- `growth_records`: weight, height, optional head circumference, age in months at the measurement.
- `vaccine_reminders`: one row per reminder sent, unique per dose, days-remaining value and day.

## Background jobs

- **Daily worker** (`src/services/cronWorker.ts`, 08:00 Asia/Phnom_Penh): for every incomplete dose due in 0 to 7
  days whose parent has connected the bot, sends one Telegram reminder per day with a "Mark as Seen" button;
  then sends birthday wishes (once per child per day, never on the day of birth). When the server starts after
  08:00 Phnom Penh time, it also runs the worker once at startup, so a day missed while asleep or restarting is
  recovered. A same-day rerun sends nothing twice.
- **Telegram poller** (`src/services/telegramBotService.ts`): long-polls `getUpdates`, records bot connectivity
  when a parent writes to the bot (replying only on the first contact or `/start`), and handles "Mark as Seen".

Both run inside the web process, so the service must stay awake and run as a single instance. On Render's Free
plan the instance sleeps after 15 idle minutes. The separate `KOMA_Keepalive_Cron` repository is a Render cron job
that requests `/health` every 10 minutes to prevent that (its README has the deployment steps).

## Deployment (Render)

`render.yaml` describes the service: Docker build, Free plan, branch `master`, health check `/health`. Secrets are
marked `sync: false` and are entered in the Render dashboard. Migrations run automatically when the container starts.
After changing `CORS_ORIGINS`, the Telegram bot or the frontend domain, also check `KOMA_SYSTEM_REFERENCE.md`.
