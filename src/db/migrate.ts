import { query, pool } from './index.js';

export async function runMigrations() {
  console.log('🔄 Running KOMA database migrations...');

  await query(`
    CREATE EXTENSION IF NOT EXISTS "pgcrypto";

    CREATE TABLE IF NOT EXISTS parents (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      telegram_id BIGINT UNIQUE NOT NULL,
      telegram_username VARCHAR(255),
      name VARCHAR(100) NOT NULL,
      name_kh VARCHAR(100),
      photo_url VARCHAR(1024),
      phone VARCHAR(50),
      email VARCHAR(255),
      address VARCHAR(255),
      app_pin_hash VARCHAR(255),
      preferred_language VARCHAR(10) NOT NULL DEFAULT 'kh',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_parents_telegram_id ON parents(telegram_id);

    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      parent_id UUID NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
      token VARCHAR(500) UNIQUE NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      ip_address VARCHAR(100),
      user_agent VARCHAR(500),
      revoked BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_parent_id ON refresh_tokens(parent_id);
    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_token ON refresh_tokens(token);

    CREATE TABLE IF NOT EXISTS children (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      parent_id UUID NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
      name VARCHAR(100) NOT NULL,
      name_kh VARCHAR(100),
      gender VARCHAR(20) NOT NULL,
      photo_url VARCHAR(1024),
      birth_date DATE NOT NULL,
      birth_time VARCHAR(10),
      birth_location VARCHAR(150) NOT NULL,
      blood_type VARCHAR(20) NOT NULL DEFAULT 'Unknown',
      allergies TEXT DEFAULT 'None recorded',
      color_theme VARCHAR(20) NOT NULL DEFAULT '#36B37E',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_children_parent_id ON children(parent_id);
    CREATE INDEX IF NOT EXISTS idx_children_birth_date ON children(birth_date);

    CREATE TABLE IF NOT EXISTS vaccine_templates (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      category VARCHAR(50) NOT NULL,
      name_en VARCHAR(100) NOT NULL,
      name_kh VARCHAR(100) NOT NULL,
      dose_number INT NOT NULL,
      total_doses INT NOT NULL,
      offset_days INT NOT NULL,
      recommended_age_months NUMERIC(4, 1) NOT NULL,
      recommended_age_label_en VARCHAR(100) NOT NULL,
      recommended_age_label_kh VARCHAR(100) NOT NULL
    );

    CREATE TABLE IF NOT EXISTS child_vaccines (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      child_id UUID NOT NULL REFERENCES children(id) ON DELETE CASCADE,
      category VARCHAR(50) NOT NULL,
      name_en VARCHAR(100) NOT NULL,
      name_kh VARCHAR(100),
      dose_number INT NOT NULL,
      total_doses INT NOT NULL,
      recommended_age_months NUMERIC(4, 1) NOT NULL,
      recommended_age_label_en VARCHAR(100) NOT NULL,
      recommended_age_label_kh VARCHAR(100) NOT NULL,
      due_date DATE NOT NULL,
      is_completed BOOLEAN NOT NULL DEFAULT FALSE,
      completed_date DATE,
      hospital VARCHAR(255),
      lot_number VARCHAR(50),
      notes TEXT,
      is_custom BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_child_vaccines_child_id ON child_vaccines(child_id);
    CREATE INDEX IF NOT EXISTS idx_child_vaccines_due_date ON child_vaccines(due_date);
    CREATE INDEX IF NOT EXISTS idx_child_vaccines_is_completed ON child_vaccines(is_completed);

    CREATE TABLE IF NOT EXISTS growth_records (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      child_id UUID NOT NULL REFERENCES children(id) ON DELETE CASCADE,
      record_date DATE NOT NULL,
      age_months NUMERIC(4, 1) NOT NULL,
      weight_kg NUMERIC(5, 2) NOT NULL,
      height_cm NUMERIC(5, 2) NOT NULL,
      head_circumference_cm NUMERIC(5, 2),
      notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_growth_records_child_id ON growth_records(child_id);
    CREATE INDEX IF NOT EXISTS idx_growth_records_record_date ON growth_records(record_date);

    -- Extended schema enhancements for Telegram bot connectivity, child age, custom vaccines, and read tracking
    ALTER TABLE parents ADD COLUMN IF NOT EXISTS bot_connected BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE parents ADD COLUMN IF NOT EXISTS bot_connected_at TIMESTAMPTZ;
    ALTER TABLE parents ADD COLUMN IF NOT EXISTS telegram_chat_id BIGINT;
    ALTER TABLE parents ADD COLUMN IF NOT EXISTS last_interaction_at TIMESTAMPTZ;

    ALTER TABLE children ADD COLUMN IF NOT EXISTS age_days INT NOT NULL DEFAULT 0;
    ALTER TABLE children ADD COLUMN IF NOT EXISTS custom_vaccines JSONB DEFAULT '[]'::jsonb;

    CREATE TABLE IF NOT EXISTS vaccine_reminders (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      vaccine_id UUID NOT NULL REFERENCES child_vaccines(id) ON DELETE CASCADE,
      child_id UUID NOT NULL REFERENCES children(id) ON DELETE CASCADE,
      parent_id UUID NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
      days_remaining INT NOT NULL,
      due_date DATE NOT NULL,
      sent_date DATE NOT NULL DEFAULT CURRENT_DATE,
      sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      read_at TIMESTAMPTZ,
      telegram_message_id BIGINT,
      channel VARCHAR(50) NOT NULL DEFAULT 'telegram',
      metadata JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_reminders_vaccine_id ON vaccine_reminders(vaccine_id);
    CREATE INDEX IF NOT EXISTS idx_reminders_parent_id ON vaccine_reminders(parent_id);
    CREATE INDEX IF NOT EXISTS idx_reminders_child_id ON vaccine_reminders(child_id);
    CREATE INDEX IF NOT EXISTS idx_reminders_is_read ON vaccine_reminders(is_read);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_reminders_unique_send ON vaccine_reminders(vaccine_id, days_remaining, sent_date);

    -- Photos are stored inline as compressed image data URLs, which exceed VARCHAR(1024).
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'parents' AND column_name = 'photo_url' AND data_type <> 'text'
      ) THEN
        ALTER TABLE parents ALTER COLUMN photo_url TYPE TEXT;
      END IF;
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'children' AND column_name = 'photo_url' AND data_type <> 'text'
      ) THEN
        ALTER TABLE children ALTER COLUMN photo_url TYPE TEXT;
      END IF;
    END $$;

    -- Prevents duplicate birthday greetings when the reminder worker runs more than once a day.
    ALTER TABLE children ADD COLUMN IF NOT EXISTS last_birthday_greeted_on DATE;
  `);

  console.log('✅ KOMA database migrations completed successfully.');
}

if (process.argv[1]?.endsWith('migrate.ts')) {
  runMigrations()
    .then(() => pool.end())
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
