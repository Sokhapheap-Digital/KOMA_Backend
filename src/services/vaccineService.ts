import { query } from '../db/index.js';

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

    return res.rows.map((v) => ({
      id: v.id,
      category: v.category,
      nameEn: v.name_en,
      nameKh: v.name_kh,
      doseNumber: v.dose_number,
      totalDoses: v.total_doses,
      recommendedAgeMonths: parseFloat(v.recommended_age_months),
      recommendedAgeLabelEn: v.recommended_age_label_en,
      recommendedAgeLabelKh: v.recommended_age_label_kh,
      dueDate: v.due_date.toISOString().split('T')[0],
      isCompleted: v.is_completed,
      completedDate: v.completed_date ? v.completed_date.toISOString().split('T')[0] : null,
      hospital: v.hospital || null,
      lotNumber: v.lot_number || null,
      notes: v.notes || null,
      isCustom: v.is_custom,
    }));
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
    return {
      id: v.id,
      category: v.category,
      nameEn: v.name_en,
      nameKh: v.name_kh,
      doseNumber: v.dose_number,
      totalDoses: v.total_doses,
      dueDate: v.due_date.toISOString().split('T')[0],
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
    return {
      id: v.id,
      category: v.category,
      nameEn: v.name_en,
      nameKh: v.name_kh,
      dueDate: v.due_date.toISOString().split('T')[0],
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
    return {
      id: v.id,
      category: v.category,
      nameEn: v.name_en,
      nameKh: v.name_kh,
      doseNumber: v.dose_number,
      totalDoses: v.total_doses,
      dueDate: v.due_date.toISOString().split('T')[0],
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

    const checkRes = await query('SELECT is_custom FROM child_vaccines WHERE id = $1 AND child_id = $2', [vaccineId, childId]);
    if (checkRes.rows.length === 0) return { success: false, error: 'Vaccine dose not found' };

    if (!checkRes.rows[0].is_custom) {
      return { success: false, error: 'Standard Cambodian MOH schedule doses cannot be deleted. You can mark them as uncompleted.' };
    }

    await query('DELETE FROM child_vaccines WHERE id = $1 AND child_id = $2', [vaccineId, childId]);
    return { success: true };
  }
}

export const vaccineService = new VaccineService();
