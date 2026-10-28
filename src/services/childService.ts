import { query, withTransaction } from '../db/index.js';
import {
  convertInputToAgeDaysAndBirthDate,
  calculateRemainingDaysTillDueDate,
  FlexibleAgeInput,
  toIsoDate,
} from '../utils/ageCalculator.js';
import { mapGrowthRow, mapVaccineRow, toCustomVaccineMirrorItem } from './mappers.js';
import { computeAgeMonths } from './growthService.js';

export interface CreateCustomVaccineInput {
  nameEn: string;
  nameKh?: string;
  category?: string;
  doseNumber?: number;
  totalDoses?: number;
  dueDate: string; // YYYY-MM-DD
  isCompleted?: boolean;
  completedDate?: string;
  hospital?: string;
  lotNumber?: string;
  notes?: string;
}

export interface CreateChildInput extends FlexibleAgeInput {
  name: string;
  nameKh?: string;
  gender: 'male' | 'female';
  photoUrl?: string | null;
  birthTime?: string | null; // HH:mm, '' or null when unknown
  birthLocation: string;
  bloodType?: string;
  allergies?: string;
  colorTheme?: string;
  hasReceivedBirthVaccines?: boolean;
  customVaccines?: CreateCustomVaccineInput[];
}

export interface UpdateChildInput extends FlexibleAgeInput {
  name?: string;
  nameKh?: string;
  gender?: 'male' | 'female';
  photoUrl?: string | null;
  birthTime?: string | null;
  birthLocation?: string;
  bloodType?: string;
  allergies?: string;
  colorTheme?: string;
}

function ageInDays(birthDate: string): number {
  return convertInputToAgeDaysAndBirthDate({ birthDate }).ageDays;
}

function hasAgeInput(input: FlexibleAgeInput): boolean {
  return Boolean(
    input.birthDate ||
      input.ageDays !== undefined ||
      input.ageMonths !== undefined ||
      input.ageYears !== undefined ||
      input.ageInput ||
      input.ageText
  );
}

export class ChildService {
  async getChildren(parentId: string, limit?: number, offset?: number) {
    const queryParams: any[] = [parentId];
    let pagination = '';
    if (limit) {
      queryParams.push(limit);
      pagination += ` LIMIT $${queryParams.length}`;
    }
    if (offset) {
      queryParams.push(offset);
      pagination += ` OFFSET $${queryParams.length}`;
    }

    const childrenRes = await query(
      `SELECT * FROM children WHERE parent_id = $1 ORDER BY birth_date ASC${pagination}`,
      queryParams
    );

    const children = [];

    for (const row of childrenRes.rows) {
      // Completed / Total vaccines
      const vaccineStatsRes = await query(
        `SELECT
           COUNT(*) as total,
           COUNT(*) FILTER (WHERE is_completed = true) as completed
         FROM child_vaccines
         WHERE child_id = $1`,
        [row.id]
      );

      const totalVaccines = parseInt(vaccineStatsRes.rows[0].total, 10) || 0;
      const completedVaccines = parseInt(vaccineStatsRes.rows[0].completed, 10) || 0;

      // Next due vaccine
      const nextDueRes = await query(
        `SELECT id, name_en, name_kh, due_date
         FROM child_vaccines
         WHERE child_id = $1 AND is_completed = false
         ORDER BY due_date ASC
         LIMIT 1`,
        [row.id]
      );

      const nextDueVaccine = nextDueRes.rows.length > 0 ? {
        id: nextDueRes.rows[0].id,
        nameEn: nextDueRes.rows[0].name_en,
        nameKh: nextDueRes.rows[0].name_kh,
        dueDate: toIsoDate(nextDueRes.rows[0].due_date),
        remainingTimeTillVaccinationDueDate: calculateRemainingDaysTillDueDate(toIsoDate(nextDueRes.rows[0].due_date)),
      } : null;

      // Latest growth record
      const latestGrowthRes = await query(
        `SELECT weight_kg, height_cm, record_date
         FROM growth_records
         WHERE child_id = $1
         ORDER BY record_date DESC, created_at DESC
         LIMIT 1`,
        [row.id]
      );

      const latestGrowth = latestGrowthRes.rows.length > 0 ? {
        weightKg: parseFloat(latestGrowthRes.rows[0].weight_kg),
        heightCm: parseFloat(latestGrowthRes.rows[0].height_cm),
        date: toIsoDate(latestGrowthRes.rows[0].record_date),
      } : null;

      const birthDateStr = toIsoDate(row.birth_date);

      children.push({
        id: row.id,
        parentId: row.parent_id,
        name: row.name,
        nameKh: row.name_kh || '',
        gender: row.gender,
        photoUrl: row.photo_url || '',
        birthDate: birthDateStr,
        birthTime: row.birth_time || '',
        birthLocation: row.birth_location,
        bloodType: row.blood_type || 'Unknown',
        allergies: row.allergies || 'None recorded',
        colorTheme: row.color_theme || '#36B37E',
        ageDays: ageInDays(birthDateStr),
        customVaccines: row.custom_vaccines || [],
        stats: {
          completedVaccines,
          totalVaccines,
          nextDueVaccine,
          latestGrowth,
        },
      });
    }

    return children;
  }

  async getChildById(parentId: string, childId: string) {
    const childRes = await query(
      `SELECT * FROM children WHERE id = $1 AND parent_id = $2`,
      [childId, parentId]
    );

    if (childRes.rows.length === 0) {
      return null;
    }

    const row = childRes.rows[0];

    // Fetch full vaccines (predefined + custom)
    const vaccinesRes = await query(
      `SELECT * FROM child_vaccines WHERE child_id = $1 ORDER BY due_date ASC, dose_number ASC`,
      [childId]
    );

    // Fetch growth records
    const growthRes = await query(
      `SELECT * FROM growth_records WHERE child_id = $1 ORDER BY record_date ASC, created_at ASC`,
      [childId]
    );

    const birthDateStr = toIsoDate(row.birth_date);

    return {
      id: row.id,
      parentId: row.parent_id,
      name: row.name,
      nameKh: row.name_kh || '',
      gender: row.gender,
      photoUrl: row.photo_url || '',
      birthDate: birthDateStr,
      birthTime: row.birth_time || '',
      birthLocation: row.birth_location,
      bloodType: row.blood_type || 'Unknown',
      allergies: row.allergies || 'None recorded',
      colorTheme: row.color_theme || '#36B37E',
      ageDays: ageInDays(birthDateStr),
      customVaccines: row.custom_vaccines || [],
      vaccines: vaccinesRes.rows.map(mapVaccineRow),
      growthRecords: growthRes.rows.map(mapGrowthRow),
    };
  }

  async createChild(parentId: string, input: CreateChildInput) {
    // 1. Convert user age input (in days, months, years, or birthDate) to days & ISO birthDate
    const { ageDays, birthDate } = convertInputToAgeDaysAndBirthDate({
      birthDate: input.birthDate,
      ageDays: input.ageDays,
      ageMonths: input.ageMonths,
      ageYears: input.ageYears,
      ageInput: input.ageInput,
      ageText: input.ageText,
    });

    const childId = await withTransaction(async (client) => {
      // 2. Insert into children table
      const insertChild = await client.query(
        `INSERT INTO children
          (parent_id, name, name_kh, gender, photo_url, birth_date, birth_time, birth_location, blood_type, allergies, color_theme, age_days, custom_vaccines)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, '[]'::jsonb)
         RETURNING id`,
        [
          parentId,
          input.name,
          input.nameKh || null,
          input.gender,
          input.photoUrl || null,
          birthDate,
          input.birthTime || null,
          input.birthLocation,
          input.bloodType || 'Unknown',
          input.allergies || 'None recorded',
          input.colorTheme || '#36B37E',
          ageDays,
        ]
      );

      const newChildId: string = insertChild.rows[0].id;

      // 3. Seed the national schedule from vaccine_templates; birth doses are auto-completed if flagged
      await client.query(
        `INSERT INTO child_vaccines
          (child_id, category, name_en, name_kh, dose_number, total_doses, recommended_age_months, recommended_age_label_en, recommended_age_label_kh, due_date, is_completed, completed_date, hospital, notes, is_custom)
         SELECT
           $1, t.category, t.name_en, t.name_kh, t.dose_number, t.total_doses, t.recommended_age_months,
           t.recommended_age_label_en, t.recommended_age_label_kh,
           $2::date + t.offset_days,
           ($3::boolean AND t.offset_days = 0),
           CASE WHEN $3::boolean AND t.offset_days = 0 THEN $2::date END,
           CASE WHEN $3::boolean AND t.offset_days = 0 THEN $4::text END,
           CASE WHEN $3::boolean AND t.offset_days = 0 THEN 'Administered at birth' END,
           false
         FROM vaccine_templates t`,
        [newChildId, birthDate, Boolean(input.hasReceivedBirthVaccines), input.birthLocation]
      );

      // 4. Initial custom vaccines go into child_vaccines and the JSONB mirror (with their real ids)
      const mirror = [];
      for (const customVax of input.customVaccines || []) {
        const inserted = await client.query(
          `INSERT INTO child_vaccines
            (child_id, category, name_en, name_kh, dose_number, total_doses, recommended_age_months, recommended_age_label_en, recommended_age_label_kh, due_date, is_completed, completed_date, hospital, lot_number, notes, is_custom)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, true)
           RETURNING *`,
          [
            newChildId,
            customVax.category || 'OTHER',
            customVax.nameEn,
            customVax.nameKh || customVax.nameEn,
            customVax.doseNumber || 1,
            customVax.totalDoses || 1,
            0,
            'Custom Vaccine',
            'វ៉ាក់សាំងបន្ថែម',
            customVax.dueDate,
            customVax.isCompleted || false,
            customVax.completedDate || null,
            customVax.hospital || null,
            customVax.lotNumber || null,
            customVax.notes || null,
          ]
        );
        mirror.push(toCustomVaccineMirrorItem(inserted.rows[0]));
      }

      if (mirror.length > 0) {
        await client.query(`UPDATE children SET custom_vaccines = $1::jsonb WHERE id = $2`, [
          JSON.stringify(mirror),
          newChildId,
        ]);
      }

      return newChildId;
    });

    return this.getChildById(parentId, childId);
  }

  async updateChild(parentId: string, childId: string, input: UpdateChildInput) {
    const existingRes = await query(
      `SELECT birth_date FROM children WHERE id = $1 AND parent_id = $2`,
      [childId, parentId]
    );
    if (existingRes.rows.length === 0) {
      return null;
    }
    const previousBirthDate = toIsoDate(existingRes.rows[0].birth_date);

    const fields: string[] = [];
    const values: any[] = [];
    let idx = 1;
    let newBirthDate: string | null = null;

    if (input.name !== undefined) {
      fields.push(`name = $${idx++}`);
      values.push(input.name);
    }
    if (input.nameKh !== undefined) {
      fields.push(`name_kh = $${idx++}`);
      values.push(input.nameKh);
    }
    if (input.gender !== undefined) {
      fields.push(`gender = $${idx++}`);
      values.push(input.gender);
    }
    if (input.photoUrl !== undefined) {
      fields.push(`photo_url = $${idx++}`);
      values.push(input.photoUrl || null);
    }

    // Handle age updates (either birthDate or ageDays / ageMonths / ageYears / ageInput)
    if (hasAgeInput(input)) {
      const { ageDays, birthDate } = convertInputToAgeDaysAndBirthDate({
        birthDate: input.birthDate,
        ageDays: input.ageDays,
        ageMonths: input.ageMonths,
        ageYears: input.ageYears,
        ageInput: input.ageInput,
        ageText: input.ageText,
      });
      newBirthDate = birthDate;
      fields.push(`birth_date = $${idx++}`);
      values.push(birthDate);
      fields.push(`age_days = $${idx++}`);
      values.push(ageDays);
    }

    if (input.birthTime !== undefined) {
      fields.push(`birth_time = $${idx++}`);
      values.push(input.birthTime || null);
    }
    if (input.birthLocation !== undefined) {
      fields.push(`birth_location = $${idx++}`);
      values.push(input.birthLocation);
    }
    if (input.bloodType !== undefined) {
      fields.push(`blood_type = $${idx++}`);
      values.push(input.bloodType);
    }
    if (input.allergies !== undefined) {
      fields.push(`allergies = $${idx++}`);
      values.push(input.allergies);
    }
    if (input.colorTheme !== undefined) {
      fields.push(`color_theme = $${idx++}`);
      values.push(input.colorTheme);
    }

    if (fields.length === 0) {
      return this.getChildById(parentId, childId);
    }

    fields.push(`updated_at = NOW()`);
    values.push(childId);
    values.push(parentId);

    await withTransaction(async (client) => {
      await client.query(
        `UPDATE children SET ${fields.join(', ')} WHERE id = $${idx++} AND parent_id = $${idx++}`,
        values
      );

      if (newBirthDate && newBirthDate !== previousBirthDate) {
        // The national schedule is relative to the birth date, so pending standard doses move with it
        // (a shift preserves any due date the parent adjusted by hand).
        await client.query(
          `UPDATE child_vaccines
           SET due_date = due_date + ($1::date - $2::date), updated_at = NOW()
           WHERE child_id = $3 AND is_custom = false AND is_completed = false`,
          [newBirthDate, previousBirthDate, childId]
        );

        const growthRes = await client.query(`SELECT id, record_date FROM growth_records WHERE child_id = $1`, [childId]);
        for (const g of growthRes.rows) {
          await client.query(`UPDATE growth_records SET age_months = $1 WHERE id = $2`, [
            computeAgeMonths(newBirthDate, toIsoDate(g.record_date)),
            g.id,
          ]);
        }
      }
    });

    return this.getChildById(parentId, childId);
  }

  async deleteChild(parentId: string, childId: string): Promise<boolean> {
    const res = await query(
      `DELETE FROM children WHERE id = $1 AND parent_id = $2`,
      [childId, parentId]
    );
    return (res.rowCount ?? 0) > 0;
  }
}

export const childService = new ChildService();
