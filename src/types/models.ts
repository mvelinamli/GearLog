export type VehicleType = 'car' | 'motorcycle';

export type CostCategory =
  | 'maintenance'
  | 'repair'
  | 'tires'
  | 'insurance'
  | 'inspection'
  | 'tax'
  | 'accessory'
  | 'other';

export type DocumentType =
  | 'inspection'
  | 'insurance'
  | 'kasko'
  | 'warranty'
  | 'registration'
  | 'other';

export interface Vehicle {
  id: string;
  user_id: string;
  vehicle_type: VehicleType;
  make: string;
  model: string;
  year: number | null;
  plate: string | null;
  mileage: number;
  notes: string | null;
  version?: number;
  client_request_id?: string | null;
  last_mutation_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface VehicleInput {
  id?: string;
  vehicle_type: VehicleType;
  make: string;
  model: string;
  year?: number | null;
  plate?: string | null;
  mileage: number;
  notes?: string | null;
  client_request_id?: string | null;
  last_mutation_id?: string | null;
  expected_version?: number;
}

export interface MaintenanceRecord {
  id: string;
  user_id: string;
  vehicle_id: string;
  maintenance_date: string; // YYYY-MM-DD
  maintenance_type: string;
  service_category_id?: string | null;
  cost_category?: CostCategory | null;
  cost: number;
  mileage_at_service: number | null;
  provider?: string | null;
  parts?: string | null;
  notes: string | null;
  next_service_date: string | null; // YYYY-MM-DD
  next_service_km: number | null;
  invoice_path: string | null;
  version?: number;
  client_request_id?: string | null;
  last_mutation_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface MaintenanceInput {
  id?: string;
  vehicle_id: string;
  maintenance_date: string;
  maintenance_type: string;
  service_category_id?: string | null;
  cost_category?: CostCategory;
  cost: number;
  mileage_at_service?: number | null;
  provider?: string | null;
  parts?: string | null;
  notes?: string | null;
  next_service_date?: string | null;
  next_service_km?: number | null;
  invoice_path?: string | null;
  client_request_id?: string | null;
  last_mutation_id?: string | null;
  expected_version?: number;
}

export interface VehicleDocument {
  id: string;
  user_id: string;
  vehicle_id: string;
  doc_type: DocumentType;
  title: string;
  provider: string | null;
  policy_number: string | null;
  start_date: string | null;
  expiry_date: string | null;
  cost: number;
  include_in_tco: boolean;
  document_path: string | null;
  notes: string | null;
  version?: number;
  client_request_id?: string | null;
  last_mutation_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface VehicleDocumentInput {
  id?: string;
  vehicle_id: string;
  doc_type: DocumentType;
  title: string;
  provider?: string | null;
  policy_number?: string | null;
  start_date?: string | null;
  expiry_date?: string | null;
  cost: number;
  include_in_tco?: boolean;
  document_path?: string | null;
  notes?: string | null;
  client_request_id?: string | null;
  last_mutation_id?: string | null;
  expected_version?: number;
}

export interface FuelLog {
  id: string;
  user_id: string;
  vehicle_id: string;
  fill_date: string; // YYYY-MM-DD
  odometer_km: number;
  liters: number;
  total_cost: number;
  price_per_liter: number | null;
  is_full_tank: boolean;
  station: string | null;
  notes: string | null;
  version?: number;
  client_request_id?: string | null;
  last_mutation_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface FuelLogInput {
  id?: string;
  vehicle_id: string;
  fill_date: string;
  odometer_km: number;
  liters: number;
  total_cost: number;
  price_per_liter?: number | null;
  is_full_tank: boolean;
  station?: string | null;
  notes?: string | null;
  client_request_id?: string | null;
  last_mutation_id?: string | null;
  expected_version?: number;
}

export interface ServiceTemplate {
  id: string;
  user_id: string;
  vehicle_type: VehicleType;
  service_category_id: string;
  name: string;
  interval_km: number | null;
  interval_days: number | null;
  default_notes: string | null;
  version?: number;
  client_request_id?: string | null;
  last_mutation_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ServiceTemplateInput {
  id?: string;
  vehicle_type: VehicleType;
  service_category_id: string;
  name: string;
  interval_km?: number | null;
  interval_days?: number | null;
  default_notes?: string | null;
  client_request_id?: string | null;
  last_mutation_id?: string | null;
  expected_version?: number;
}

export type ReminderStatus = 'overdue' | 'upcoming' | 'ok';
export type ReminderSource = 'maintenance' | 'document';

export interface MaintenanceReminder {
  recordId: string;
  source: ReminderSource;
  vehicleId: string;
  vehicleLabel: string;
  vehicleType: VehicleType;
  maintenanceType: string;
  serviceCategoryId: string;
  nextServiceDate: string | null;
  nextServiceKm: number | null;
  daysRemaining: number | null;
  kmRemaining: number | null;
  status: ReminderStatus;
}

export interface ReminderThresholds {
  daysThreshold: number;
  kmThreshold: number;
}

export interface NotificationSettings {
  enabled: boolean;
  daysThreshold: number;
  kmThreshold: number;
}

export interface FuelConsumptionInterval {
  endLogId: string;
  startLogId: string;
  startDate: string;
  endDate: string;
  distanceKm: number;
  litersUsed: number;
  litersPer100Km: number;
  partialCount: number;
}

export interface VehicleFuelSummary {
  vehicleId: string;
  totalLiters: number;
  totalFuelCost: number;
  logCount: number;
  averageLitersPer100Km: number | null;
  lastLitersPer100Km: number | null;
  intervals: FuelConsumptionInterval[];
}

export interface SpendByCategory {
  label: string;
  total: number;
  count: number;
  percentage: number;
}

export interface SpendByVehicle {
  vehicleId: string;
  label: string;
  vehicleType: VehicleType;
  total: number;
  maintenanceTotal: number;
  fuelTotal: number;
  documentTotal: number;
  count: number;
  percentage: number;
}

export interface SpendByMonth {
  monthKey: string; // YYYY-MM
  label: string;
  total: number;
  count: number;
}

export interface GarageStats {
  totalVehicles: number;
  carCount: number;
  motorcycleCount: number;
  totalRecords: number;
  totalFuelLogs: number;
  totalDocuments: number;
  totalSpend: number;
  totalMaintenanceSpend: number;
  totalFuelSpend: number;
  totalDocumentSpend: number;
  averageRecordCost: number;
  overdueCount: number;
  upcomingCount: number;
  spendByVehicle: SpendByVehicle[];
  spendByType: SpendByCategory[];
  spendByCostCategory: SpendByCategory[];
  spendByMonth: SpendByMonth[];
  reminders: MaintenanceReminder[];
}

export type OfflineEntityType =
  | 'vehicle'
  | 'maintenance'
  | 'document'
  | 'fuel'
  | 'template';

export type OfflineActionType =
  | 'create'
  | 'update'
  | 'delete'
  | 'advance_mileage';

export interface OfflineAttachment {
  localUri: string;
  base64?: string | null;
  mimeType: string;
  vehicleId: string;
  deterministicPath?: string;
  prefix?: 'fatura' | 'belge';
}

export interface OfflineQueueItem {
  id: string;
  clientRequestId: string;
  userId: string;
  entity: OfflineEntityType;
  action: OfflineActionType;
  entityId?: string;
  dependsOnVehicleId?: string;
  expectedVersion?: number;
  payload?: Record<string, unknown>;
  attachment?: OfflineAttachment | null;
  createdAt: string;
  attempts: number;
  nextRetryAt: number;
  lastError?: string | null;
}

export interface SyncConflict {
  id: string;
  userId: string;
  entity: OfflineEntityType;
  action: OfflineActionType;
  entityId: string;
  localPayload: Record<string, unknown>;
  serverSnapshot: Record<string, unknown> | null;
  createdAt: string;
  message: string;
}
