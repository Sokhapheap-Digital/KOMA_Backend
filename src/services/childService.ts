import { query } from '../db/index.js';
import { calculateDueDate } from '../data/cambodiaVaccineSchedule.js';
import { convertInputToAgeDaysAndBirthDate, calculateRemainingDaysTillDueDate, FlexibleAgeInput } from '../utils/ageCalculator.js';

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
  photoUrl?: string;
  birthTime?: string; // HH:mm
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
  photoUrl?: string;
  birthTime?: string;
  birthLocation?: string;
  bloodType?: string;
  allergies?: string;
  colorTheme?: string;
}

export class ChildService {
  async getChildren(parentId: string, limit?: number, offset?: number) {
    // Build pagination clauses
    const limitClause = limit ? `LIMIT $2` : '';
    const offsetClause = offset ? `OFFSET $3` : '';
    const queryParams: any[] = [parentId];
    if (limit) queryParams.push(limit);
    if (offset) queryParams.push(offset);

    const childrenRes = await query(
      `SELECT * FROM children WHERE parent_id = $1 ORDER BY birth_date ASC ${limitClause} ${offsetClause}`,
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
        dueDate: nextDueRes.rows[0].due_date.toISOString().split('T')[0],
        remainingTimeTillVaccinationDueDate: calculateRemainingDaysTillDueDate(nextDueRes.rows[0].due_date),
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
        date: latestGrowthRes.rows[0].record_date.toISOString().split('T')[0],
      } : null;

      const birthDateStr = row.birth_date.toISOString().split('T')[0];
      const dynamicAgeDays = Math.max(0, Math.floor((Date.now() - new Date(birthDateStr).getTime()) / (1000 * 60 * 60 * 24)));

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
        ageDays: dynamicAgeDays,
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

    const vaccines = vaccinesRes.rows.map((v) => {
      const dueDateStr = v.due_date.toISOString().split('T')[0];
      return {
        id: v.id,
        category: v.category,
        nameEn: v.name_en,
        nameKh: v.name_kh,
        doseNumber: v.dose_number,
        totalDoses: v.total_doses,
        recommendedAgeMonths: parseFloat(v.recommended_age_months),
        recommendedAgeLabelEn: v.recommended_age_label_en,
        recommendedAgeLabelKh: v.recommended_age_label_kh,
        dueDate: dueDateStr,
        remainingTimeTillVaccinationDueDate: calculateRemainingDaysTillDueDate(v.due_date),
        isCompleted: v.is_completed,
        completedDate: v.completed_date ? v.completed_date.toISOString().split('T')[0] : null,
        hospital: v.hospital || null,
        lotNumber: v.lot_number || null,
        notes: v.notes || null,
        isCustom: v.is_custom,
      };
    });

    // Fetch growth records
    const growthRes = await query(
      `SELECT * FROM growth_records WHERE child_id = $1 ORDER BY record_date ASC, created_at ASC`,
      [childId]
    );

    const growthRecords = growthRes.rows.map((g) => ({
      id: g.id,
      date: g.record_date.toISOString().split('T')[0],
      ageMonths: parseFloat(g.age_months),
      weightKg: parseFloat(g.weight_kg),
      heightCm: parseFloat(g.height_cm),
      headCircumferenceCm: g.head_circumference_cm ? parseFloat(g.head_circumference_cm) : null,
      notes: g.notes || null,
    }));

    const birthDateStr = row.birth_date.toISOString().split('T')[0];
    const dynamicAgeDays = Math.max(0, Math.floor((Date.now() - new Date(birthDateStr).getTime()) / (1000 * 60 * 60 * 24)));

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
      ageDays: dynamicAgeDays,
      customVaccines: row.custom_vaccines || [],
      vaccines,
      growthRecords,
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

    const initialCustomVaccines = input.customVaccines || [];

    // 2. Insert into children table (Telegram Child Entry)
    const insertChild = await query(
      `INSERT INTO children
        (parent_id, name, name_kh, gender, photo_url, birth_date, birth_time, birth_location, blood_type, allergies, color_theme, age_days, custom_vaccines)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING *`,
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
        JSON.stringify(initialCustomVaccines),
      ]
    );

    const child = insertChild.rows[0];

    // 3. Seed predefined vaccines from vaccine_templates
    const templatesRes = await query(`SELECT * FROM vaccine_templates ORDER BY offset_days ASC`);
    for (const tpl of templatesRes.rows) {
      const dueDate = calculateDueDate(birthDate, tpl.offset_days);

      // Auto-complete birth vaccines if flagged
      const isBirthVaccine = tpl.offset_days === 0;
      const isCompleted = Boolean(input.hasReceivedBirthVaccines && isBirthVaccine);
      const completedDate = isCompleted ? birthDate : null;
      const hospital = isCompleted ? input.birthLocation : null;
      const notes = isCompleted ? 'Administered at birth' : null;

      await query(
        `INSERT INTO child_vaccines
          (child_id, category, name_en, name_kh, dose_number, total_doses, recommended_age_months, recommended_age_label_en, recommended_age_label_kh, due_date, is_completed, completed_date, hospital, notes, is_custom)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, false)`,
        [
          child.id,
          tpl.category,
          tpl.name_en,
          tpl.name_kh,
          tpl.dose_number,
          tpl.total_doses,
          tpl.recommended_age_months,
          tpl.recommended_age_label_en,
          tpl.recommended_age_label_kh,
          dueDate,
          isCompleted,
          completedDate,
          hospital,
          notes,
        ]
      );
    }

    // 4. If initial custom vaccines were provided, insert them into child_vaccines as well
    for (const customVax of initialCustomVaccines) {
      await query(
        `INSERT INTO child_vaccines
          (child_id, category, name_en, name_kh, dose_number, total_doses, recommended_age_months, recommended_age_label_en, recommended_age_label_kh, due_date, is_completed, completed_date, hospital, lot_number, notes, is_custom)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, true)`,
        [
          child.id,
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
    }

    return this.getChildById(parentId, child.id);
  }

  async updateChild(parentId: string, childId: string, input: UpdateChildInput) {
    const fields: string[] = [];
    const values: any[] = [];
    let idx = 1;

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
      values.push(input.photoUrl);
    }

    // Handle age updates (either birthDate or ageDays / ageMonths / ageYears / ageInput)
    if (input.birthDate || input.ageDays !== undefined || input.ageMonths !== undefined || input.ageYears !== undefined || input.ageInput || input.ageText) {
      const { ageDays, birthDate } = convertInputToAgeDaysAndBirthDate({
        birthDate: input.birthDate,
        ageDays: input.ageDays,
        ageMonths: input.ageMonths,
        ageYears: input.ageYears,
        ageInput: input.ageInput,
        ageText: input.ageText,
      });
      fields.push(`birth_date = $${idx++}`);
      values.push(birthDate);
      fields.push(`age_days = $${idx++}`);
      values.push(ageDays);
    }

    if (input.birthTime !== undefined) {
      fields.push(`birth_time = $${idx++}`);
      values.push(input.birthTime);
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

    await query(
      `UPDATE children SET ${fields.join(', ')} WHERE id = $${idx++} AND parent_id = $${idx++}`,
      values
    );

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
