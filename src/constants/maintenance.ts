import { VehicleType } from '../types/models';

export const VEHICLE_TYPE_LABELS: Record<VehicleType, string> = {
  car: 'Otomobil',
  motorcycle: 'Motosiklet',
};

export const MAINTENANCE_TYPES = [
  'Yağ ve Filtre Değişimi',
  'Periyodik Bakım',
  'Fren Sistemi',
  'Lastik Değişimi',
  'Akü',
  'Zincir / Kayış',
  'Muayene (TÜVTÜRK)',
  'Sigorta / Kasko',
  'Mekanik Tamir',
  'Diğer',
] as const;

export const TURKISH_MONTHS_SHORT = [
  'Oca',
  'Şub',
  'Mar',
  'Nis',
  'May',
  'Haz',
  'Tem',
  'Ağu',
  'Eyl',
  'Eki',
  'Kas',
  'Ara',
] as const;
