import {
  FuelLogInput,
  MaintenanceInput,
  ServiceTemplateInput,
  VehicleDocumentInput,
  VehicleInput,
} from '../types/models';
import { isValidIsoDate } from './formatters';

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) return 'E-posta adresi zorunludur.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return 'Geçerli bir e-posta adresi girin.';
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (!password) return 'Şifre zorunludur.';
  if (password.length < 6) {
    return 'Şifre en az 6 karakter olmalıdır.';
  }
  return null;
}

export function validateVehicleInput(input: VehicleInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (input.vehicle_type !== 'car' && input.vehicle_type !== 'motorcycle') {
    errors.vehicle_type = 'Araç türü otomobil veya motosiklet olmalıdır.';
  }

  if (!input.make || !input.make.trim()) {
    errors.make = 'Marka zorunludur.';
  } else if (input.make.trim().length > 80) {
    errors.make = 'Marka en fazla 80 karakter olabilir.';
  }

  if (!input.model || !input.model.trim()) {
    errors.model = 'Model zorunludur.';
  } else if (input.model.trim().length > 80) {
    errors.model = 'Model en fazla 80 karakter olabilir.';
  }

  if (input.year !== undefined && input.year !== null) {
    if (!Number.isInteger(input.year) || input.year < 1900 || input.year > 2100) {
      errors.year = 'Model yılı 1900 ile 2100 arasında olmalıdır.';
    }
  }

  if (input.plate && input.plate.trim().length > 20) {
    errors.plate = 'Plaka en fazla 20 karakter olabilir.';
  }

  if (!Number.isInteger(input.mileage) || input.mileage < 0 || input.mileage > 10000000) {
    errors.mileage = 'Kilometre 0 ile 10.000.000 arasında tam sayı olmalıdır.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateMaintenanceInput(input: MaintenanceInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (!input.vehicle_id || !input.vehicle_id.trim()) {
    errors.vehicle_id = 'Bir araç seçmelisiniz.';
  }

  if (!input.maintenance_date || !isValidIsoDate(input.maintenance_date)) {
    errors.maintenance_date = 'Bakım tarihi YYYY-AA-GG formatında geçerli bir tarih olmalıdır.';
  }

  if (!input.maintenance_type || !input.maintenance_type.trim()) {
    errors.maintenance_type = 'Bakım türü zorunludur.';
  } else if (input.maintenance_type.trim().length > 80) {
    errors.maintenance_type = 'Bakım türü en fazla 80 karakter olabilir.';
  }

  if (!Number.isFinite(input.cost) || input.cost < 0) {
    errors.cost = 'Tutar 0 veya daha büyük geçerli bir sayı olmalıdır.';
  }

  if (input.mileage_at_service !== undefined && input.mileage_at_service !== null) {
    if (
      !Number.isInteger(input.mileage_at_service) ||
      input.mileage_at_service < 0 ||
      input.mileage_at_service > 10000000
    ) {
      errors.mileage_at_service = 'Bakım kilometresi 0 ile 10.000.000 arasında olmalıdır.';
    }
  }

  if (input.next_service_date) {
    if (!isValidIsoDate(input.next_service_date)) {
      errors.next_service_date = 'Sonraki bakım tarihi YYYY-AA-GG formatında olmalıdır.';
    } else if (
      isValidIsoDate(input.maintenance_date) &&
      input.next_service_date < input.maintenance_date
    ) {
      errors.next_service_date = 'Sonraki bakım tarihi bakım tarihinden önce olamaz.';
    }
  }

  if (input.next_service_km !== undefined && input.next_service_km !== null) {
    if (
      !Number.isInteger(input.next_service_km) ||
      input.next_service_km < 0 ||
      input.next_service_km > 10000000
    ) {
      errors.next_service_km = 'Sonraki bakım kilometresi geçerli bir tam sayı olmalıdır.';
    } else if (
      input.mileage_at_service !== undefined &&
      input.mileage_at_service !== null &&
      input.next_service_km < input.mileage_at_service
    ) {
      errors.next_service_km = 'Sonraki bakım km değeri işlem kilometresinden küçük olamaz.';
    }
  }

  if (input.provider && input.provider.trim().length > 120) {
    errors.provider = 'Servis / usta adı en fazla 120 karakter olabilir.';
  }

  if (input.parts && input.parts.trim().length > 1000) {
    errors.parts = 'Parça listesi en fazla 1000 karakter olabilir.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateDocumentInput(input: VehicleDocumentInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (!input.vehicle_id || !input.vehicle_id.trim()) {
    errors.vehicle_id = 'Bir araç seçmelisiniz.';
  }

  if (!input.title || !input.title.trim()) {
    errors.title = 'Belge başlığı zorunludur.';
  } else if (input.title.trim().length > 120) {
    errors.title = 'Belge başlığı en fazla 120 karakter olabilir.';
  }

  if (input.start_date && !isValidIsoDate(input.start_date)) {
    errors.start_date = 'Başlangıç tarihi YYYY-AA-GG formatında olmalıdır.';
  }

  if (input.expiry_date && !isValidIsoDate(input.expiry_date)) {
    errors.expiry_date = 'Bitiş tarihi YYYY-AA-GG formatında olmalıdır.';
  }

  if (
    input.start_date &&
    input.expiry_date &&
    isValidIsoDate(input.start_date) &&
    isValidIsoDate(input.expiry_date) &&
    input.expiry_date < input.start_date
  ) {
    errors.expiry_date = 'Bitiş tarihi başlangıç tarihinden önce olamaz.';
  }

  if (!Number.isFinite(input.cost) || input.cost < 0) {
    errors.cost = 'Tutar 0 veya daha büyük olmalıdır.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateFuelLogInput(input: FuelLogInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (!input.vehicle_id || !input.vehicle_id.trim()) {
    errors.vehicle_id = 'Bir araç seçmelisiniz.';
  }

  if (!input.fill_date || !isValidIsoDate(input.fill_date)) {
    errors.fill_date = 'Dolum tarihi YYYY-AA-GG formatında geçerli bir tarih olmalıdır.';
  }

  if (
    !Number.isInteger(input.odometer_km) ||
    input.odometer_km < 0 ||
    input.odometer_km > 10000000
  ) {
    errors.odometer_km = 'Kilometre 0 ile 10.000.000 arasında tam sayı olmalıdır.';
  }

  if (!Number.isFinite(input.liters) || input.liters <= 0 || input.liters > 1000) {
    errors.liters = 'Litre değeri 0 ile 1000 arasında olmalıdır.';
  }

  if (!Number.isFinite(input.total_cost) || input.total_cost < 0) {
    errors.total_cost = 'Toplam tutar 0 veya daha büyük olmalıdır.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateServiceTemplateInput(
  input: ServiceTemplateInput
): ValidationResult {
  const errors: Record<string, string> = {};

  if (input.vehicle_type !== 'car' && input.vehicle_type !== 'motorcycle') {
    errors.vehicle_type = 'Araç türü geçersiz.';
  }

  if (!input.name || !input.name.trim()) {
    errors.name = 'Şablon adı zorunludur.';
  } else if (input.name.trim().length > 100) {
    errors.name = 'Şablon adı en fazla 100 karakter olabilir.';
  }

  if (!input.service_category_id || !input.service_category_id.trim()) {
    errors.service_category_id = 'Bakım kategorisi zorunludur.';
  }

  if (input.interval_km !== undefined && input.interval_km !== null) {
    if (
      !Number.isInteger(input.interval_km) ||
      input.interval_km <= 0 ||
      input.interval_km > 500000
    ) {
      errors.interval_km = 'Kilometre aralığı 1 ile 500.000 arasında olmalıdır.';
    }
  }

  if (input.interval_days !== undefined && input.interval_days !== null) {
    if (
      !Number.isInteger(input.interval_days) ||
      input.interval_days <= 0 ||
      input.interval_days > 3650
    ) {
      errors.interval_days = 'Gün aralığı 1 ile 3.650 arasında olmalıdır.';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
