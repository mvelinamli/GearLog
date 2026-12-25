import { resolveServiceCategoryId } from '../constants/maintenance';
import {
  FuelLog,
  MaintenanceRecord,
  Vehicle,
  VehicleDocument,
} from '../types/models';
import { computeGarageStats } from '../utils/stats';

const VEHICLES: Vehicle[] = [
  {
    id: 'veh-a',
    user_id: 'u1',
    vehicle_type: 'motorcycle',
    make: 'Yamaha',
    model: 'MT-07',
    year: 2023,
    plate: '34 A 100',
    mileage: 18500,
    notes: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'veh-b',
    user_id: 'u1',
    vehicle_type: 'car',
    make: 'Toyota',
    model: 'Corolla',
    year: 2021,
    plate: '34 B 200',
    mileage: 61000,
    notes: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
];

describe('Service cycles, stable category IDs, and TCO without double counting', () => {
  const refDate = new Date(2026, 11, 28); // 2026-12-28

  test('resolves stable category IDs and deterministic custom slugs', () => {
    expect(resolveServiceCategoryId(null, 'Yağ ve Filtre Değişimi')).toBe('oil_filter');
    expect(resolveServiceCategoryId('brakes', 'Özel Fren')).toBe('brakes');
    expect(resolveServiceCategoryId(null, 'Şanzıman Yağı')).toBe('custom:sanziman_yagi');
  });

  test('latest same vehicle/service cycle supersedes old reminder without suppressing unrelated services or vehicles', () => {
    const records: MaintenanceRecord[] = [
      // Old overdue oil change on veh-a -> MUST be superseded by newer oil_filter on veh-a
      {
        id: 'old-oil-a',
        user_id: 'u1',
        vehicle_id: 'veh-a',
        maintenance_date: '2026-01-10',
        maintenance_type: 'Yağ ve Filtre Değişimi',
        service_category_id: 'oil_filter',
        cost: 2000,
        mileage_at_service: 12000,
        notes: null,
        next_service_date: '2026-07-10', // overdue
        next_service_km: 17000, // overdue
        invoice_path: null,
        created_at: '2026-01-10T10:00:00Z',
        updated_at: '2026-01-10T10:00:00Z',
      },
      // Newer oil change on veh-a -> supersedes old-oil-a, status ok
      {
        id: 'new-oil-a',
        user_id: 'u1',
        vehicle_id: 'veh-a',
        maintenance_date: '2026-12-01',
        maintenance_type: 'Yağ ve Filtre Değişimi',
        service_category_id: 'oil_filter',
        cost: 2500,
        mileage_at_service: 18000,
        notes: null,
        next_service_date: '2027-06-01',
        next_service_km: 24000,
        invoice_path: null,
        created_at: '2026-12-01T10:00:00Z',
        updated_at: '2026-12-01T10:00:00Z',
      },
      // Unrelated service (brakes) on veh-a -> MUST stay overdue
      {
        id: 'brakes-a',
        user_id: 'u1',
        vehicle_id: 'veh-a',
        maintenance_date: '2026-02-01',
        maintenance_type: 'Fren Sistemi',
        service_category_id: 'brakes',
        cost: 1500,
        mileage_at_service: 13000,
        notes: null,
        next_service_date: '2026-11-01', // overdue
        next_service_km: null,
        invoice_path: null,
        created_at: '2026-02-01T10:00:00Z',
        updated_at: '2026-02-01T10:00:00Z',
      },
      // Same category (oil_filter) on DIFFERENT vehicle veh-b -> MUST stay overdue
      {
        id: 'oil-b',
        user_id: 'u1',
        vehicle_id: 'veh-b',
        maintenance_date: '2026-03-01',
        maintenance_type: 'Yağ ve Filtre Değişimi',
        service_category_id: 'oil_filter',
        cost: 3000,
        mileage_at_service: 50000,
        notes: null,
        next_service_date: '2026-10-01',
        next_service_km: 60000, // overdue at 61000
        invoice_path: null,
        created_at: '2026-03-01T10:00:00Z',
        updated_at: '2026-03-01T10:00:00Z',
      },
    ];

    const stats = computeGarageStats(VEHICLES, records, refDate);
    const ids = stats.reminders.map((r) => r.recordId);

    expect(ids).not.toContain('old-oil-a');
    expect(ids).toContain('new-oil-a');
    expect(ids).toContain('brakes-a');
    expect(ids).toContain('oil-b');
    expect(stats.overdueCount).toBe(2); // brakes-a and oil-b
  });

  test('computes total ownership cost without double counting excluded documents', () => {
    const records: MaintenanceRecord[] = [
      {
        id: 'm1',
        user_id: 'u1',
        vehicle_id: 'veh-b',
        maintenance_date: '2026-12-01',
        maintenance_type: 'Sigorta / Kasko',
        service_category_id: 'insurance',
        cost_category: 'insurance',
        cost: 5000,
        mileage_at_service: 60500,
        notes: null,
        next_service_date: null,
        next_service_km: null,
        invoice_path: null,
        created_at: '2026-12-01T10:00:00Z',
        updated_at: '2026-12-01T10:00:00Z',
      },
    ];
    const fuelLogs: FuelLog[] = [
      {
        id: 'f1',
        user_id: 'u1',
        vehicle_id: 'veh-b',
        fill_date: '2026-12-10',
        odometer_km: 60800,
        liters: 40,
        total_cost: 1800,
        price_per_liter: 45,
        is_full_tank: true,
        station: 'Test',
        notes: null,
        created_at: '2026-12-10T10:00:00Z',
        updated_at: '2026-12-10T10:00:00Z',
      },
    ];
    const documents: VehicleDocument[] = [
      // Duplicate insurance doc marked include_in_tco: false -> must NOT double count
      {
        id: 'd1',
        user_id: 'u1',
        vehicle_id: 'veh-b',
        doc_type: 'insurance',
        title: 'Trafik Sigortası',
        provider: 'Test Sigorta',
        policy_number: 'P1',
        start_date: '2026-12-01',
        expiry_date: '2027-01-10',
        cost: 5000,
        include_in_tco: false,
        document_path: null,
        notes: null,
        created_at: '2026-12-01T10:00:00Z',
        updated_at: '2026-12-01T10:00:00Z',
      },
      // Inspection doc marked include_in_tco: true -> included once
      {
        id: 'd2',
        user_id: 'u1',
        vehicle_id: 'veh-b',
        doc_type: 'inspection',
        title: 'TÜVTÜRK Muayene',
        provider: 'TÜVTÜRK',
        policy_number: null,
        start_date: '2026-12-05',
        expiry_date: '2028-12-05',
        cost: 2200,
        include_in_tco: true,
        document_path: null,
        notes: null,
        created_at: '2026-12-05T10:00:00Z',
        updated_at: '2026-12-05T10:00:00Z',
      },
    ];

    const stats = computeGarageStats(VEHICLES, records, refDate, {
      fuelLogs,
      documents,
      thresholds: { daysThreshold: 20, kmThreshold: 500 },
    });

    expect(stats.totalMaintenanceSpend).toBe(5000);
    expect(stats.totalFuelSpend).toBe(1800);
    expect(stats.totalDocumentSpend).toBe(2200);
    expect(stats.totalSpend).toBe(9000); // 5000 + 1800 + 2200 (no double count!)
    expect(stats.reminders.some((r) => r.recordId === 'd1' && r.status === 'upcoming')).toBe(true);
  });
});
