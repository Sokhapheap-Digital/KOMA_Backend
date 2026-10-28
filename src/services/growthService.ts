import { query } from '../db/index.js';
import { toIsoDate } from '../utils/ageCalculator.js';
import { mapGrowthRow } from './mappers.js';

export interface LogGrowthInput {
  date: string; // YYYY-MM-DD
  weightKg: number;
  heightCm: number;
  headCircumferenceCm?: number;
  notes?: string;
}

/** Age in months (one decimal) between a birth date and a measurement date, both YYYY-MM-DD. */
export function computeAgeMonths(birthDate: string, recordDate: string): number {
  const [by, bm, bd] = birthDate.split('-').map(Number);
  const [ry, rm, rd] = recordDate.split('-').map(Number);

  let months = (ry - by) * 12 + (rm - bm);
  const dayDiff = rd - bd;
  months += dayDiff / 30.4;
  return Math.max(0, Math.round(months * 10) / 10);
}

export class GrowthService {
  private async verifyChildOwnership(parentId: string, childId: string): Promise<string | null> {
    const res = await query('SELECT birth_date FROM children WHERE id = $1 AND parent_id = $2', [childId, parentId]);
    if (res.rows.length === 0) return null;
    return toIsoDate(res.rows[0].birth_date);
  }

  async getGrowthRecords(parentId: string, childId: string) {
    const birthDate = await this.verifyChildOwnership(parentId, childId);
    if (!birthDate) return null;

    const res = await query(
      `SELECT * FROM growth_records
       WHERE child_id = $1
       ORDER BY record_date ASC, created_at ASC`,
      [childId]
    );

    return res.rows.map(mapGrowthRow);
  }

  async logGrowth(parentId: string, childId: string, input: LogGrowthInput) {
    const birthDateStr = await this.verifyChildOwnership(parentId, childId);
    if (!birthDateStr) return null;

    const ageMonths = computeAgeMonths(birthDateStr, input.date);

    const res = await query(
      `INSERT INTO growth_records
        (child_id, record_date, age_months, weight_kg, height_cm, head_circumference_cm, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        childId,
        input.date,
        ageMonths,
        input.weightKg,
        input.heightCm,
        input.headCircumferenceCm || null,
        input.notes || null,
      ]
    );

    return mapGrowthRow(res.rows[0]);
  }

  async deleteGrowthRecord(parentId: string, childId: string, growthRecordId: string): Promise<boolean> {
    const birthDate = await this.verifyChildOwnership(parentId, childId);
    if (!birthDate) return false;

    const res = await query(
      `DELETE FROM growth_records WHERE id = $1 AND child_id = $2`,
      [growthRecordId, childId]
    );

    return (res.rowCount ?? 0) > 0;
  }
}

export const growthService = new GrowthService();
