export type VehicleType = 'car' | 'motorcycle';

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
  created_at: string;
  updated_at: string;
}

export interface VehicleInput {
  vehicle_type: VehicleType;
  make: string;
  model: string;
  year?: number | null;
  plate?: string | null;
  mileage: number;
  notes?: string | null;
}

export interface MaintenanceRecord {
  id: string;
  user_id: string;
  vehicle_id: string;
  maintenance_date: string; // YYYY-MM-DD
  maintenance_type: string;
  cost: number;
  mileage_at_service: number | null;
  notes: string | null;
  next_service_date: string | null; // YYYY-MM-DD
  next_service_km: number | null;
  invoice_path: string | null;
  created_at: string;
  updated_at: string;
}

export interface MaintenanceInput {
  vehicle_id: string;
  maintenance_date: string;
  maintenance_type: string;
  cost: number;
  mileage_at_service?: number | null;
  notes?: string | null;
  next_service_date?: string | null;
  next_service_km?: number | null;
  invoice_path?: string | null;
}

export type ReminderStatus = 'overdue' | 'upcoming' | 'ok';

export interface MaintenanceReminder {
  recordId: string;
  vehicleId: string;
  vehicleLabel: string;
  vehicleType: VehicleType;
  maintenanceType: string;
  nextServiceDate: string | null;
  nextServiceKm: number | null;
  daysRemaining: number | null;
  kmRemaining: number | null;
  status: ReminderStatus;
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
  totalSpend: number;
  averageRecordCost: number;
  overdueCount: number;
  upcomingCount: number;
  spendByVehicle: SpendByVehicle[];
  spendByType: SpendByCategory[];
  spendByMonth: SpendByMonth[];
  reminders: MaintenanceReminder[];
}
