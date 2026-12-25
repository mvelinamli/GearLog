import { CostCategory, DocumentType, VehicleType } from '../types/models';

export const VEHICLE_TYPE_LABELS: Record<VehicleType, string> = {
  car: 'Otomobil',
  motorcycle: 'Motosiklet',
};

export interface ServiceCategoryDef {
  id: string;
  label: string;
  defaultCostCategory: CostCategory;
  vehicleTypes?: VehicleType[];
}

export const SERVICE_CATEGORIES: readonly ServiceCategoryDef[] = [
  { id: 'oil_filter', label: 'Yağ ve Filtre Değişimi', defaultCostCategory: 'maintenance' },
  { id: 'periodic_service', label: 'Periyodik Bakım', defaultCostCategory: 'maintenance' },
  { id: 'brakes', label: 'Fren Sistemi', defaultCostCategory: 'maintenance' },
  { id: 'tires', label: 'Lastik Değişimi', defaultCostCategory: 'tires' },
  { id: 'battery', label: 'Akü', defaultCostCategory: 'maintenance' },
  { id: 'chain_belt', label: 'Zincir / Kayış', defaultCostCategory: 'maintenance' },
  {
    id: 'valve_clearance',
    label: 'Subap Ayarı',
    defaultCostCategory: 'maintenance',
    vehicleTypes: ['motorcycle'],
  },
  {
    id: 'fork_suspension',
    label: 'Ön Maşa / Süspansiyon',
    defaultCostCategory: 'maintenance',
    vehicleTypes: ['motorcycle'],
  },
  { id: 'coolant_fluids', label: 'Soğutma / Hidrolik Sıvıları', defaultCostCategory: 'maintenance' },
  { id: 'inspection', label: 'Muayene (TÜVTÜRK)', defaultCostCategory: 'inspection' },
  { id: 'insurance', label: 'Sigorta / Kasko', defaultCostCategory: 'insurance' },
  { id: 'mechanical', label: 'Mekanik Tamir', defaultCostCategory: 'repair' },
  { id: 'other', label: 'Diğer', defaultCostCategory: 'other' },
] as const;

export const MAINTENANCE_TYPES = SERVICE_CATEGORIES.map((c) => c.label);

export const COST_CATEGORY_LABELS: Record<CostCategory, string> = {
  maintenance: 'Bakım',
  repair: 'Tamir',
  tires: 'Lastik',
  insurance: 'Sigorta / Kasko',
  inspection: 'Muayene',
  tax: 'MTV / Vergi',
  accessory: 'Aksesuar / Ekipman',
  other: 'Diğer',
};

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  inspection: 'Muayene (TÜVTÜRK)',
  insurance: 'Trafik Sigortası',
  kasko: 'Kasko',
  warranty: 'Garanti Belgesi',
  registration: 'Ruhsat / Belge',
  other: 'Diğer Belge',
};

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

export function slugifyTurkish(value: string): string {
  const map: Record<string, string> = {
    ç: 'c',
    ğ: 'g',
    ı: 'i',
    i: 'i',
    ö: 'o',
    ş: 's',
    ü: 'u',
  };
  return value
    .trim()
    .toLowerCase()
    .replace(/[çğıiöşü]/g, (ch) => map[ch] ?? ch)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

/**
 * Resolves a stable service_category_id from explicit ID or Turkish label.
 * Ensures v1.0.1 records (where service_category_id is null) map cleanly to stable IDs.
 */
export function resolveServiceCategoryId(
  explicitId: string | null | undefined,
  maintenanceTypeLabel: string
): string {
  if (explicitId && explicitId.trim()) {
    return explicitId.trim();
  }
  const normalized = maintenanceTypeLabel.trim().toLowerCase();
  const match = SERVICE_CATEGORIES.find(
    (c) => c.label.toLowerCase() === normalized || c.id === normalized
  );
  if (match) return match.id;
  const slug = slugifyTurkish(maintenanceTypeLabel);
  return slug ? `custom:${slug}` : 'other';
}

export function inferCostCategory(
  explicitCategory: CostCategory | null | undefined,
  serviceCategoryId: string
): CostCategory {
  if (explicitCategory) return explicitCategory;
  const match = SERVICE_CATEGORIES.find((c) => c.id === serviceCategoryId);
  return match?.defaultCostCategory ?? 'maintenance';
}
