export interface FlexibleAgeInput {
  birthDate?: string;
  ageDays?: number;
  ageMonths?: number;
  ageYears?: number;
  ageText?: string;
  ageInput?: {
    value: number;
    unit: 'days' | 'months' | 'years';
  };
}

/**
 * Normalizes a DATE column value to 'YYYY-MM-DD'. DATE columns arrive as strings (see db/index.ts);
 * Date objects are formatted with local calendar fields so no timezone shift is introduced.
 */
export function toIsoDate(value: string | Date): string {
  if (typeof value === 'string') return value.slice(0, 10);
  const yyyy = value.getFullYear();
  const mm = String(value.getMonth() + 1).padStart(2, '0');
  const dd = String(value.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Converts user-provided age input in various formats (days, months, years, or text)
 * to an exact age in days and corresponding ISO birth date string (YYYY-MM-DD).
 */
export function convertInputToAgeDaysAndBirthDate(input: FlexibleAgeInput): {
  ageDays: number;
  birthDate: string;
} {
  const now = new Date();
  now.setHours(0, 0, 0, 0);

  // 1. Direct birthDate string (YYYY-MM-DD)
  if (input.birthDate && /^\d{4}-\d{2}-\d{2}$/.test(input.birthDate)) {
    const [y, m, d] = input.birthDate.split('-').map(Number);
    const birth = new Date(y, m - 1, d);
    birth.setHours(0, 0, 0, 0);
    const diffMs = now.getTime() - birth.getTime();
    const ageDays = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
    return { ageDays, birthDate: input.birthDate };
  }

  let calculatedDays = 0;

  // 2. Structured ageInput { value, unit }
  if (input.ageInput && typeof input.ageInput.value === 'number') {
    const val = input.ageInput.value;
    if (input.ageInput.unit === 'days') {
      calculatedDays = Math.max(0, Math.round(val));
    } else if (input.ageInput.unit === 'months') {
      calculatedDays = Math.max(0, Math.round(val * 30.4375));
    } else if (input.ageInput.unit === 'years') {
      calculatedDays = Math.max(0, Math.round(val * 365.25));
    }
  }
  // 3. ageDays parameter
  else if (typeof input.ageDays === 'number') {
    calculatedDays = Math.max(0, Math.round(input.ageDays));
  }
  // 4. ageMonths parameter
  else if (typeof input.ageMonths === 'number') {
    calculatedDays = Math.max(0, Math.round(input.ageMonths * 30.4375));
  }
  // 5. ageYears parameter
  else if (typeof input.ageYears === 'number') {
    calculatedDays = Math.max(0, Math.round(input.ageYears * 365.25));
  }
  // 6. Parsed from free text e.g. "3 months", "45 days", "1 year"
  else if (input.ageText) {
    const match = input.ageText.trim().match(/^(\d+(?:\.\d+)?)\s*(d|day|days|m|mo|month|months|y|yr|year|years)?$/i);
    if (match) {
      const val = parseFloat(match[1]);
      const unit = (match[2] || 'days').toLowerCase();
      if (unit.startsWith('y')) {
        calculatedDays = Math.max(0, Math.round(val * 365.25));
      } else if (unit.startsWith('m')) {
        calculatedDays = Math.max(0, Math.round(val * 30.4375));
      } else {
        calculatedDays = Math.max(0, Math.round(val));
      }
    }
  }

  // Derive birth date from calculated days
  const birthDateObj = new Date(now.getTime() - calculatedDays * 24 * 60 * 60 * 1000);
  const yyyy = birthDateObj.getFullYear();
  const mm = String(birthDateObj.getMonth() + 1).padStart(2, '0');
  const dd = String(birthDateObj.getDate()).padStart(2, '0');
  const birthDate = `${yyyy}-${mm}-${dd}`;

  return {
    ageDays: calculatedDays,
    birthDate,
  };
}

/**
 * Calculates Remaining Time Till Vaccination Due Date (measured in days).
 * Positive number = days until due date.
 * 0 = due today.
 * Negative number = overdue by that many days.
 */
export function calculateRemainingDaysTillDueDate(dueDate: string | Date): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const due = typeof dueDate === 'string'
    ? new Date(dueDate.includes('T') ? dueDate : `${dueDate}T00:00:00`)
    : new Date(dueDate);
  due.setHours(0, 0, 0, 0);

  const diffMs = due.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export function calculateAge(birthDateStr: string): {
  years: number;
  months: number;
  days: number;
  totalMonths: number;
  labelEn: string;
  labelKh: string;
} {
  const [y, m, d] = birthDateStr.split('-').map(Number);
  const birth = new Date(y, m - 1, d);
  const now = new Date();

  let years = now.getFullYear() - birth.getFullYear();
  let months = now.getMonth() - birth.getMonth();
  let days = now.getDate() - birth.getDate();

  if (days < 0) {
    months--;
    const prevMonthLastDay = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
    days += prevMonthLastDay;
  }
  if (months < 0) {
    years--;
    months += 12;
  }

  const totalMonths = Math.max(0, years * 12 + months + Math.round((days / 30.4) * 10) / 10);

  let labelEn = '';
  let labelKh = '';

  if (years > 0) {
    labelEn = `${years} yr ${months} mo`;
    labelKh = `${years} ឆ្នាំ ${months} ខែ`;
  } else if (months > 0) {
    labelEn = `${months} mo ${days} d`;
    labelKh = `${months} ខែ ${days} ថ្ងៃ`;
  } else {
    labelEn = `${days} days`;
    labelKh = `${days} ថ្ងៃ`;
  }

  return { years, months, days, totalMonths, labelEn, labelKh };
}

export function isBirthdayToday(birthDateStr: string): boolean {
  if (!birthDateStr) return false;
  const now = new Date();
  const [, m, d] = birthDateStr.split('-').map(Number);
  return now.getMonth() + 1 === m && now.getDate() === d;
}

export function formatDate(dateStr: string, lang: 'en' | 'kh' = 'en'): string {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (lang === 'kh') {
    return `${d}/${m}/${y}`;
  }
  return `${d.toString().padStart(2, '0')}/${m.toString().padStart(2, '0')}/${y}`;
}
