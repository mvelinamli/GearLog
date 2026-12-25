import { MaintenanceRecord, Vehicle } from '../types/models';
import { computeGarageStats } from '../utils/stats';

const SYNTHETIC_VEHICLES: Vehicle[] = [
  {
    id: 'veh-car-1',
    user_id: 'user-synth-1',
    vehicle_type: 'car',
    make: 'Honda',
    model: 'Civic',
    year: 2021,
    plate: '34 SYN 001',
    mileage: 59400,
    notes: null,
    created_at: '2026-01-10T10:00:00Z',
    updated_at: '2026-01-10T10:00:00Z',
  },
  {
    id: 'veh-moto-1',
    user_id: 'user-synth-1',
    vehicle_type: 'motorcycle',
    make: 'Yamaha',
    model: 'MT-07',
    year: 2023,
    plate: '34 SYN 002',
    mileage: 15200,
    notes: null,
    created_at: '2026-02-10T10:00:00Z',
    updated_at: '2026-02-10T10:00:00Z',
  },
];

const SYNTHETIC_RECORDS: MaintenanceRecord[] = [
  {
    id: 'rec-1',
    user_id: 'user-synth-1',
    vehicle_id: 'veh-car-1',
    maintenance_date: '2026-11-15',
    maintenance_type: 'Periyodik Bakım',
    cost: 6000,
    mileage_at_service: 50000,
    notes: 'Sentetik test bakımı',
    next_service_date: '2027-01-10',
    next_service_km: 60000,
    invoice_path: 'user-synth-1/veh-car-1/fatura-1.jpg',
    created_at: '2026-11-15T10:00:00Z',
    updated_at: '2026-11-15T10:00:00Z',
  },
  {
    id: 'rec-2',
    user_id: 'user-synth-1',
    vehicle_id: 'veh-moto-1',
    maintenance_date: '2026-12-01',
    maintenance_type: 'Zincir / Kayış',
    cost: 2000,
    mileage_at_service: 14000,
    notes: null,
    next_service_date: '2026-12-15', // overdue relative to Dec 28, 2026
    next_service_km: 15000, // overdue relative to 15200 km
    invoice_path: null,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
  },
];

describe('computeGarageStats with synthetic data', () => {
  const refDate = new Date(2026, 11, 28); // 28 Dec 2026

  test('computes totals, counts, vehicle & category distributions, and reminders', () => {
    const stats = computeGarageStats(SYNTHETIC_VEHICLES, SYNTHETIC_RECORDS, refDate);

    expect(stats.totalVehicles).toBe(2);
    expect(stats.carCount).toBe(1);
    expect(stats.motorcycleCount).toBe(1);
    expect(stats.totalRecords).toBe(2);
    expect(stats.totalSpend).toBe(8000);
    expect(stats.averageRecordCost).toBe(4000);

    expect(stats.overdueCount).toBe(1);
    expect(stats.upcomingCount).toBe(1);
    expect(stats.reminders[0].status).toBe('overdue');
    expect(stats.reminders[0].vehicleId).toBe('veh-moto-1');
    expect(stats.reminders[1].status).toBe('upcoming');
    expect(stats.reminders[1].kmRemaining).toBe(600);

    expect(stats.spendByVehicle[0].vehicleId).toBe('veh-car-1');
    expect(stats.spendByVehicle[0].percentage).toBe(75);
    expect(stats.spendByType[0].label).toBe('Periyodik Bakım');
    expect(stats.spendByMonth).toHaveLength(2);
    expect(stats.spendByMonth[0].monthKey).toBe('2026-12');
  });
});
