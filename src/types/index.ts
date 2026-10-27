export type Language = 'en' | 'kh';

export type VaccineCategoryType = 
  | 'BCG'
  | 'OPV'
  | 'HIB'
  | 'PCV'
  | 'OTHER';

export type GenderType = 'male' | 'female';

export type BloodType = 
  | 'A+' 
  | 'A-' 
  | 'B+' 
  | 'B-' 
  | 'AB+' 
  | 'AB-' 
  | 'O+' 
  | 'O-' 
  | 'Unknown';

export interface Parent {
  id: string;
  telegramId: number;
  telegramUsername?: string | null;
  telegramChatId?: number | null;
  botConnected: boolean;
  botConnectedAt?: string | null;
  name: string;
  nameKh?: string | null;
  photoUrl?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  appPinHash?: string | null;
  preferredLanguage: Language;
  createdAt: string;
  updatedAt: string;
}

export interface Child {
  id: string;
  parentId: string;
  name: string;
  nameKh?: string | null;
  gender: GenderType;
  photoUrl?: string | null;
  birthDate: string; // YYYY-MM-DD
  birthTime?: string | null; // HH:mm
  birthLocation: string;
  bloodType: BloodType;
  allergies?: string | null;
  colorTheme: string;
  ageDays: number; // Age measured in days
  customVaccines?: any[]; // Specifically designed custom vaccine records inside child table
  createdAt: string;
  updatedAt: string;
}

export interface ChildVaccine {
  id: string;
  childId: string;
  category: VaccineCategoryType;
  nameEn: string;
  nameKh?: string | null;
  doseNumber: number;
  totalDoses: number;
  recommendedAgeMonths: number;
  recommendedAgeLabelEn: string;
  recommendedAgeLabelKh: string;
  dueDate: string; // YYYY-MM-DD (Vaccination Due Date)
  remainingTimeTillVaccinationDueDate?: number; // Measured in days
  isCompleted: boolean;
  completedDate?: string | null; // YYYY-MM-DD
  hospital?: string | null;
  lotNumber?: string | null;
  notes?: string | null;
  isCustom: boolean;
  updatedAt: string;
}

export interface VaccineReminder {
  id: string;
  vaccineId: string;
  childId: string;
  parentId: string;
  daysRemaining: number;
  dueDate: string;
  sentAt: string;
  isRead: boolean;
  readAt?: string | null;
  telegramMessageId?: number | null;
  channel: string;
  metadata?: Record<string, any>;
  createdAt: string;
}

export interface GrowthRecord {
  id: string;
  childId: string;
  recordDate: string; // YYYY-MM-DD
  ageMonths: number;
  weightKg: number;
  heightCm: number;
  headCircumferenceCm?: number | null;
  notes?: string | null;
  createdAt: string;
}

export interface VaccineTemplate {
  id?: string;
  category: VaccineCategoryType;
  nameEn: string;
  nameKh: string;
  doseNumber: number;
  totalDoses: number;
  offsetDays: number;
  recommendedAgeMonths: number;
  recommendedAgeLabelEn: string;
  recommendedAgeLabelKh: string;
}

export interface TelegramAuthPayload {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: number;
  hash: string;
}

export interface AuthenticatedUser {
  id: string;
  telegramId: number;
  preferredLanguage: Language;
}
