import { query, pool } from './index.js';
import { CAMBODIA_NATIONAL_SCHEDULE } from '../data/cambodiaVaccineSchedule.js';

export async function seedVaccineTemplates() {
  console.log('🌱 Seeding Cambodian MOH NIP Vaccine Templates...');

  const existing = await query('SELECT COUNT(*) as count FROM vaccine_templates');
  if (parseInt(existing.rows[0].count, 10) > 0) {
    console.log('ℹ️ Vaccine templates already seeded.');
    return;
  }

  for (const tpl of CAMBODIA_NATIONAL_SCHEDULE) {
    await query(
      `INSERT INTO vaccine_templates 
        (category, name_en, name_kh, dose_number, total_doses, offset_days, recommended_age_months, recommended_age_label_en, recommended_age_label_kh)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        tpl.category,
        tpl.nameEn,
        tpl.nameKh,
        tpl.doseNumber,
        tpl.totalDoses,
        tpl.offsetDays,
        tpl.recommendedAgeMonths,
        tpl.recommendedAgeLabelEn,
        tpl.recommendedAgeLabelKh,
      ]
    );
  }

  console.log(`✅ Seeded ${CAMBODIA_NATIONAL_SCHEDULE.length} standard Cambodian vaccine templates.`);
}

export async function seedDemoData() {
  console.log('👶 Seeding sample demo parent and child for demonstration...');

  // Check if demo parent exists
  const parentRes = await query('SELECT id FROM parents WHERE telegram_id = $1', [827364512]);
  let parentId: string;

  if (parentRes.rows.length === 0) {
    const insertParent = await query(
      `INSERT INTO parents 
        (telegram_id, telegram_username, telegram_chat_id, bot_connected, bot_connected_at, name, name_kh, phone, email, address, preferred_language, photo_url)
       VALUES ($1, $2, $1, true, NOW(), $3, $4, $5, $6, $7, $8, $9)
       RETURNING id`,
      [
        827364512,
        'sokhachan',
        'Sokha Chan',
        'ចាន់ សុខា',
        '+855 12 345 678',
        'sokha.family@gmail.com',
        'Phnom Penh, Cambodia',
        'kh',
        'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=400&q=80',
      ]
    );
    parentId = insertParent.rows[0].id;
  } else {
    parentId = parentRes.rows[0].id;
    await query(
      `UPDATE parents SET bot_connected = true, telegram_chat_id = COALESCE(telegram_chat_id, telegram_id) WHERE id = $1`,
      [parentId]
    );
  }

  // Check child Dara Chan
  const childRes = await query('SELECT id FROM children WHERE parent_id = $1 AND name = $2', [parentId, 'Dara Chan']);
  if (childRes.rows.length === 0) {
    const birthDateStr = '2025-06-15';
    const ageDays = Math.max(0, Math.floor((Date.now() - new Date(birthDateStr).getTime()) / 86400000));
    const insertChild = await query(
      `INSERT INTO children
        (parent_id, name, name_kh, gender, birth_date, birth_time, birth_location, blood_type, allergies, color_theme, photo_url, age_days, custom_vaccines)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, '[]'::jsonb)
       RETURNING id`,
      [
        parentId,
        'Dara Chan',
        'ចាន់ តារា',
        'male',
        birthDateStr,
        '08:30',
        'National Pediatric Hospital, Phnom Penh',
        'O+',
        'None recorded',
        '#36B37E',
        'https://images.unsplash.com/photo-1519689680058-324335c77eba?w=400&q=80',
        ageDays,
      ]
    );
    const childId = insertChild.rows[0].id;

    // Seed vaccines for child Dara Chan
    const templates = await query('SELECT * FROM vaccine_templates ORDER BY offset_days ASC');
    for (const tpl of templates.rows) {
      // Calculate dueDate = birthDate + offsetDays
      const birth = new Date('2025-06-15');
      const due = new Date(birth.getTime() + tpl.offset_days * 86400000);
      const dueDateStr = due.toISOString().split('T')[0];

      // Mark birth vaccines (BCG and HepB) as completed
      const isCompleted = tpl.offset_days === 0 || tpl.offset_days <= 70;
      const completedDate = isCompleted ? dueDateStr : null;
      const hospital = isCompleted ? 'National Pediatric Hospital, Phnom Penh' : null;

      await query(
        `INSERT INTO child_vaccines
          (child_id, category, name_en, name_kh, dose_number, total_doses, recommended_age_months, recommended_age_label_en, recommended_age_label_kh, due_date, is_completed, completed_date, hospital, lot_number, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          childId,
          tpl.category,
          tpl.name_en,
          tpl.name_kh,
          tpl.dose_number,
          tpl.total_doses,
          tpl.recommended_age_months,
          tpl.recommended_age_label_en,
          tpl.recommended_age_label_kh,
          dueDateStr,
          isCompleted,
          completedDate,
          hospital,
          isCompleted ? 'LOT-99281A' : null,
          isCompleted ? 'Administered on schedule without fever' : null,
        ]
      );
    }

    // Seed growth records for Dara
    await query(
      `INSERT INTO growth_records (child_id, record_date, age_months, weight_kg, height_cm, head_circumference_cm, notes)
       VALUES 
        ($1, '2025-06-15', 0, 3.3, 50.0, 35.0, 'Birth measurement at NPH'),
        ($1, '2025-12-15', 6, 7.9, 67.5, 43.0, 'Healthy 6 months milestone check'),
        ($1, '2026-06-15', 12, 9.6, 75.0, 45.5, '1 year checkup')`,
      [childId]
    );

    console.log('✅ Demo parent, child, schedule, and growth records created successfully.');
  }
}

if (process.argv[1]?.endsWith('seed.ts')) {
  seedVaccineTemplates()
    .then(() => seedDemoData())
    .then(() => pool.end())
    .catch((err) => {
      console.error('Seeding failed:', err);
      process.exit(1);
    });
}
