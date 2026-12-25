import { MaintenanceInput, VehicleInput } from '../types/models';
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

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
