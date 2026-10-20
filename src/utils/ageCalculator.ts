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
