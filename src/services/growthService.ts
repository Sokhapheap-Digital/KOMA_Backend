import { query } from '../db/index.js';

export interface LogGrowthInput {
  date: string; // YYYY-MM-DD
  weightKg: number;
  heightCm: number;
  headCircumferenceCm?: number;
  notes?: string;
}

export class GrowthService {
  private async verifyChildOwnership(parentId: string, childId: string): Promise<string | null> {
    const res = await query('SELECT birth_date FROM children WHERE id = $1 AND parent_id = $2', [childId, parentId]);
    if (res.rows.length === 0) return null;
    return res.rows[0].birth_date.toISOString().split('T')[0];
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

    return res.rows.map((g) => ({
      id: g.id,
      date: g.record_date.toISOString().split('T')[0],
      ageMonths: parseFloat(g.age_months),
      weightKg: parseFloat(g.weight_kg),
      heightCm: parseFloat(g.height_cm),
      headCircumferenceCm: g.head_circumference_cm ? parseFloat(g.head_circumference_cm) : null,
      notes: g.notes || null,
      createdAt: g.created_at.toISOString(),
    }));
  }

  async logGrowth(parentId: string, childId: string, input: LogGrowthInput) {
    const birthDateStr = await this.verifyChildOwnership(parentId, childId);
    if (!birthDateStr) return null;

    // Compute age in months from birthDate to recordDate
    const [by, bm, bd] = birthDateStr.split('-').map(Number);
    const [ry, rm, rd] = input.date.split('-').map(Number);

    let months = (ry - by) * 12 + (rm - bm);
    const dayDiff = rd - bd;
    months += dayDiff / 30.4;
    const ageMonths = Math.max(0, Math.round(months * 10) / 10);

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

    const g = res.rows[0];
    return {
      id: g.id,
      date: g.record_date.toISOString().split('T')[0],
      ageMonths: parseFloat(g.age_months),
      weightKg: parseFloat(g.weight_kg),
      heightCm: parseFloat(g.height_cm),
      headCircumferenceCm: g.head_circumference_cm ? parseFloat(g.head_circumference_cm) : null,
      notes: g.notes || null,
      createdAt: g.created_at.toISOString(),
    };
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
