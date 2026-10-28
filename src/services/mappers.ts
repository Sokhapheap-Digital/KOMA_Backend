import { calculateRemainingDaysTillDueDate, toIsoDate } from '../utils/ageCalculator.js';

/** API shape of a child_vaccines row. Every vaccine endpoint returns this full shape. */
export function mapVaccineRow(v: any) {
  const dueDate = toIsoDate(v.due_date);
  return {
    id: v.id,
    childId: v.child_id,
    category: v.category,
    nameEn: v.name_en,
    nameKh: v.name_kh,
    doseNumber: v.dose_number,
    totalDoses: v.total_doses,
    recommendedAgeMonths: parseFloat(v.recommended_age_months),
    recommendedAgeLabelEn: v.recommended_age_label_en,
    recommendedAgeLabelKh: v.recommended_age_label_kh,
    dueDate,
    remainingTimeTillVaccinationDueDate: calculateRemainingDaysTillDueDate(dueDate),
    isCompleted: v.is_completed,
    completedDate: v.completed_date ? toIsoDate(v.completed_date) : null,
    hospital: v.hospital || null,
    lotNumber: v.lot_number || null,
    notes: v.notes || null,
    isCustom: v.is_custom,
  };
}

/** Item stored in the children.custom_vaccines JSONB mirror (child_vaccines is the source of truth). */
export function toCustomVaccineMirrorItem(v: any) {
  return {
    id: v.id,
    nameEn: v.name_en,
    nameKh: v.name_kh,
    category: v.category,
    doseNumber: v.dose_number,
    totalDoses: v.total_doses,
    dueDate: toIsoDate(v.due_date),
    isCompleted: v.is_completed,
    completedDate: v.completed_date ? toIsoDate(v.completed_date) : null,
    hospital: v.hospital || null,
    lotNumber: v.lot_number || null,
    notes: v.notes || null,
  };
}

/** API shape of a growth_records row. */
export function mapGrowthRow(g: any) {
  return {
    id: g.id,
    childId: g.child_id,
    date: toIsoDate(g.record_date),
    ageMonths: parseFloat(g.age_months),
    weightKg: parseFloat(g.weight_kg),
    heightCm: parseFloat(g.height_cm),
    headCircumferenceCm: g.head_circumference_cm ? parseFloat(g.head_circumference_cm) : null,
    notes: g.notes || null,
    createdAt: g.created_at instanceof Date ? g.created_at.toISOString() : g.created_at,
  };
}
