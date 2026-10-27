import { query } from '../db/index.js';
import { calculateRemainingDaysTillDueDate } from '../utils/ageCalculator.js';

export interface CompleteVaccineInput {
  completedDate: string; // YYYY-MM-DD
  hospital: string;
  lotNumber?: string;
  notes?: string;
}

export interface AddCustomVaccineInput {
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

export class VaccineService {
  private async verifyChildOwnership(parentId: string, childId: string): Promise<boolean> {
    const res = await query('SELECT id FROM children WHERE id = $1 AND parent_id = $2', [childId, parentId]);
    return res.rows.length > 0;
  }

  async getVaccines(parentId: string, childId: string, filter?: string) {
    const isOwner = await this.verifyChildOwnership(parentId, childId);
    if (!isOwner) return null;

    let filterClause = '';
    if (filter === 'completed') {
      filterClause = 'AND is_completed = true';
    } else if (filter === 'due') {
      filterClause = 'AND is_completed = false AND due_date <= CURRENT_DATE';
    } else if (filter === 'upcoming') {
      filterClause = 'AND is_completed = false AND due_date > CURRENT_DATE';
    }

    const res = await query(
      `SELECT * FROM child_vaccines 
       WHERE child_id = $1 ${filterClause}
       ORDER BY due_date ASC, dose_number ASC`,
      [childId]
    );

    return res.rows.map((v) => {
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
  }

  /**
   * Modify or set own Vaccination Due Date for any vaccine (predefined or custom).
   */
  async updateVaccineDueDate(
    parentId: string,
    childId: string,
    vaccineId: string,
    newDueDate: string
  ) {
    const isOwner = await this.verifyChildOwnership(parentId, childId);
    if (!isOwner) return null;

    const res = await query(
      `UPDATE child_vaccines
       SET due_date = $1,
           updated_at = NOW()
       WHERE id = $2 AND child_id = $3
       RETURNING *`,
      [newDueDate, vaccineId, childId]
    );

    if (res.rows.length === 0) return null;
    const v = res.rows[0];

    // If it's a custom vaccine, sync into children.custom_vaccines JSONB
    if (v.is_custom) {
      await query(
        `UPDATE children
         SET custom_vaccines = (
           SELECT COALESCE(
             jsonb_agg(
               CASE 
                 WHEN item->>'id' = $1 OR item->>'nameEn' = $2 
                 THEN jsonb_set(item, '{dueDate}', to_jsonb($3::text))
                 ELSE item
               END
             ),
             '[]'::jsonb
           )
           FROM jsonb_array_elements(COALESCE(custom_vaccines, '[]'::jsonb)) as item
         )
         WHERE id = $4 AND parent_id = $5`,
        [vaccineId, v.name_en, newDueDate, childId, parentId]
      );
    }

    const dueDateStr = v.due_date.toISOString().split('T')[0];
    return {
      id: v.id,
      category: v.category,
      nameEn: v.name_en,
      nameKh: v.name_kh,
      doseNumber: v.dose_number,
      totalDoses: v.total_doses,
      dueDate: dueDateStr,
      remainingTimeTillVaccinationDueDate: calculateRemainingDaysTillDueDate(v.due_date),
      isCompleted: v.is_completed,
      completedDate: v.completed_date ? v.completed_date.toISOString().split('T')[0] : null,
      hospital: v.hospital,
      lotNumber: v.lot_number,
      notes: v.notes,
      isCustom: v.is_custom,
    };
  }

  async completeVaccine(parentId: string, childId: string, vaccineId: string, input: CompleteVaccineInput) {
    const isOwner = await this.verifyChildOwnership(parentId, childId);
    if (!isOwner) return null;

    const res = await query(
      `UPDATE child_vaccines 
       SET is_completed = true,
           completed_date = $1,
           hospital = $2,
           lot_number = $3,
           notes = $4,
           updated_at = NOW()
       WHERE id = $5 AND child_id = $6
       RETURNING *`,
      [
        input.completedDate,
        input.hospital,
        input.lotNumber || null,
        input.notes || null,
        vaccineId,
        childId,
      ]
    );

    if (res.rows.length === 0) return null;
    const v = res.rows[0];
    const dueDateStr = v.due_date.toISOString().split('T')[0];
    return {
      id: v.id,
      category: v.category,
      nameEn: v.name_en,
      nameKh: v.name_kh,
      doseNumber: v.dose_number,
      totalDoses: v.total_doses,
      dueDate: dueDateStr,
      remainingTimeTillVaccinationDueDate: calculateRemainingDaysTillDueDate(v.due_date),
      isCompleted: v.is_completed,
      completedDate: v.completed_date ? v.completed_date.toISOString().split('T')[0] : null,
      hospital: v.hospital,
      lotNumber: v.lot_number,
      notes: v.notes,
      isCustom: v.is_custom,
    };
  }

  async uncompleteVaccine(parentId: string, childId: string, vaccineId: string) {
    const isOwner = await this.verifyChildOwnership(parentId, childId);
    if (!isOwner) return null;

    const res = await query(
      `UPDATE child_vaccines 
       SET is_completed = false,
           completed_date = NULL,
           hospital = NULL,
           lot_number = NULL,
           notes = NULL,
           updated_at = NOW()
       WHERE id = $1 AND child_id = $2
       RETURNING *`,
      [vaccineId, childId]
    );

    if (res.rows.length === 0) return null;
    const v = res.rows[0];
    const dueDateStr = v.due_date.toISOString().split('T')[0];
    return {
      id: v.id,
      category: v.category,
      nameEn: v.name_en,
      nameKh: v.name_kh,
      dueDate: dueDateStr,
      remainingTimeTillVaccinationDueDate: calculateRemainingDaysTillDueDate(v.due_date),
      isCompleted: false,
      completedDate: null,
      hospital: null,
      lotNumber: null,
      notes: null,
      isCustom: v.is_custom,
    };
  }

  async addCustomVaccine(parentId: string, childId: string, input: AddCustomVaccineInput) {
    const isOwner = await this.verifyChildOwnership(parentId, childId);
    if (!isOwner) return null;

    // 1. Insert into child_vaccines
    const res = await query(
      `INSERT INTO child_vaccines
        (child_id, category, name_en, name_kh, dose_number, total_doses, recommended_age_months, recommended_age_label_en, recommended_age_label_kh, due_date, is_completed, completed_date, hospital, lot_number, notes, is_custom)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, true)
       RETURNING *`,
      [
        childId,
        input.category || 'OTHER',
        input.nameEn,
        input.nameKh || input.nameEn,
        input.doseNumber || 1,
        input.totalDoses || 1,
        0,
        'Custom Dose',
        'ដូសបន្ថែម',
        input.dueDate,
        input.isCompleted || false,
        input.completedDate || null,
        input.hospital || null,
        input.lotNumber || null,
        input.notes || null,
      ]
    );

    const v = res.rows[0];

    // 2. Sync specifically designed custom_vaccines column in children table
    const customItem = {
      id: v.id,
      nameEn: v.name_en,
      nameKh: v.name_kh,
      category: v.category,
      doseNumber: v.dose_number,
      totalDoses: v.total_doses,
      dueDate: input.dueDate,
      isCompleted: v.is_completed,
      completedDate: input.completedDate || null,
      hospital: input.hospital || null,
      lotNumber: input.lotNumber || null,
      notes: input.notes || null,
    };

    await query(
      `UPDATE children
       SET custom_vaccines = COALESCE(custom_vaccines, '[]'::jsonb) || $1::jsonb,
           updated_at = NOW()
       WHERE id = $2 AND parent_id = $3`,
      [JSON.stringify([customItem]), childId, parentId]
    );

    const dueDateStr = v.due_date.toISOString().split('T')[0];
    return {
      id: v.id,
      category: v.category,
      nameEn: v.name_en,
      nameKh: v.name_kh,
      doseNumber: v.dose_number,
      totalDoses: v.total_doses,
      dueDate: dueDateStr,
      remainingTimeTillVaccinationDueDate: calculateRemainingDaysTillDueDate(v.due_date),
      isCompleted: v.is_completed,
      completedDate: v.completed_date ? v.completed_date.toISOString().split('T')[0] : null,
      hospital: v.hospital,
      lotNumber: v.lot_number,
      notes: v.notes,
      isCustom: true,
    };
  }

  async deleteCustomVaccine(parentId: string, childId: string, vaccineId: string): Promise<{ success: boolean; error?: string }> {
    const isOwner = await this.verifyChildOwnership(parentId, childId);
    if (!isOwner) return { success: false, error: 'Child not found' };

    const checkRes = await query('SELECT is_custom, name_en FROM child_vaccines WHERE id = $1 AND child_id = $2', [vaccineId, childId]);
    if (checkRes.rows.length === 0) return { success: false, error: 'Vaccine dose not found' };

    if (!checkRes.rows[0].is_custom) {
      return { success: false, error: 'Standard Cambodian MOH schedule doses cannot be deleted. You can mark them as uncompleted.' };
    }

    // Remove from child_vaccines
    await query('DELETE FROM child_vaccines WHERE id = $1 AND child_id = $2', [vaccineId, childId]);

    // Remove from children.custom_vaccines JSONB array
    await query(
      `UPDATE children
       SET custom_vaccines = (
         SELECT COALESCE(
           jsonb_agg(item),
           '[]'::jsonb
         )
         FROM jsonb_array_elements(COALESCE(custom_vaccines, '[]'::jsonb)) as item
         WHERE item->>'id' != $1 AND item->>'nameEn' != $2
       )
       WHERE id = $3 AND parent_id = $4`,
      [vaccineId, checkRes.rows[0].name_en, childId, parentId]
    );

    return { success: true };
  }
}

export const vaccineService = new VaccineService();
