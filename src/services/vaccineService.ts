import { query } from '../db/index.js';
import { mapVaccineRow, toCustomVaccineMirrorItem } from './mappers.js';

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

    return res.rows.map(mapVaccineRow);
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
                 WHEN item->>'id' = $1 OR (item->>'id' IS NULL AND item->>'nameEn' = $2)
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

    return mapVaccineRow(v);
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
    return mapVaccineRow(res.rows[0]);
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
    return mapVaccineRow(res.rows[0]);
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

    // 2. Sync the custom_vaccines JSONB mirror on the children table
    await query(
      `UPDATE children
       SET custom_vaccines = COALESCE(custom_vaccines, '[]'::jsonb) || $1::jsonb,
           updated_at = NOW()
       WHERE id = $2 AND parent_id = $3`,
      [JSON.stringify([toCustomVaccineMirrorItem(v)]), childId, parentId]
    );

    return mapVaccineRow(v);
  }

  async deleteCustomVaccine(parentId: string, childId: string, vaccineId: string): Promise<{ success: boolean; status?: number; error?: string }> {
    const isOwner = await this.verifyChildOwnership(parentId, childId);
    if (!isOwner) return { success: false, status: 404, error: 'Child not found' };

    const checkRes = await query('SELECT is_custom, name_en FROM child_vaccines WHERE id = $1 AND child_id = $2', [vaccineId, childId]);
    if (checkRes.rows.length === 0) return { success: false, status: 404, error: 'Vaccine dose not found' };

    if (!checkRes.rows[0].is_custom) {
      return { success: false, status: 400, error: 'Standard Cambodian MOH schedule doses cannot be deleted. You can mark them as uncompleted.' };
    }

    // Remove from child_vaccines
    await query('DELETE FROM child_vaccines WHERE id = $1 AND child_id = $2', [vaccineId, childId]);

    // Remove only this dose from the JSONB mirror (legacy items without an id are matched by name)
    await query(
      `UPDATE children
       SET custom_vaccines = (
         SELECT COALESCE(
           jsonb_agg(item),
           '[]'::jsonb
         )
         FROM jsonb_array_elements(COALESCE(custom_vaccines, '[]'::jsonb)) as item
         WHERE COALESCE(item->>'id', '') <> $1
           AND NOT (item->>'id' IS NULL AND item->>'nameEn' IS NOT DISTINCT FROM $2)
       )
       WHERE id = $3 AND parent_id = $4`,
      [vaccineId, checkRes.rows[0].name_en, childId, parentId]
    );

    return { success: true };
  }
}

export const vaccineService = new VaccineService();
