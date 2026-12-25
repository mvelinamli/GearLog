import {
  validateEmail,
  validateMaintenanceInput,
  validatePassword,
  validateVehicleInput,
} from '../utils/validators';

describe('validators', () => {
  test('validates email and password rules', () => {
    expect(validateEmail('demo@gearlog.example')).toBeNull();
    expect(validateEmail('invalid-email')).not.toBeNull();
    expect(validatePassword('123456')).toBeNull();
    expect(validatePassword('123')).not.toBeNull();
  });

  test('validates valid car and motorcycle inputs', () => {
    const car = validateVehicleInput({
      vehicle_type: 'car',
      make: 'Toyota',
      model: 'Corolla',
      year: 2022,
      plate: '34 GL 101',
      mileage: 45200,
    });
    expect(car.valid).toBe(true);

    const moto = validateVehicleInput({
      vehicle_type: 'motorcycle',
      make: 'Yamaha',
      model: 'MT-07',
      mileage: 12400,
    });
    expect(moto.valid).toBe(true);
  });

  test('rejects invalid vehicle fields', () => {
    const res = validateVehicleInput({
      vehicle_type: 'car',
      make: '   ',
      model: '',
      year: 1800,
      mileage: -50,
    });
    expect(res.valid).toBe(false);
    expect(res.errors.make).toBeDefined();
    expect(res.errors.model).toBeDefined();
    expect(res.errors.year).toBeDefined();
    expect(res.errors.mileage).toBeDefined();
  });

  test('validates maintenance input and next service consistency', () => {
    const ok = validateMaintenanceInput({
      vehicle_id: 'veh-1',
      maintenance_date: '2026-12-01',
      maintenance_type: 'Yağ ve Filtre Değişimi',
      cost: 3450.5,
      mileage_at_service: 45000,
      next_service_date: '2027-06-01',
      next_service_km: 55000,
    });
    expect(ok.valid).toBe(true);

    const invalid = validateMaintenanceInput({
      vehicle_id: 'veh-1',
      maintenance_date: '2026-12-10',
      maintenance_type: 'Fren Sistemi',
      cost: -10,
      mileage_at_service: 50000,
      next_service_date: '2026-11-01',
      next_service_km: 48000,
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.cost).toBeDefined();
    expect(invalid.errors.next_service_date).toBeDefined();
    expect(invalid.errors.next_service_km).toBeDefined();
  });
});
