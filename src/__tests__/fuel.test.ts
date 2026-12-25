import { FuelLog } from '../types/models';
import { computeVehicleFuelSummary } from '../utils/fuelStats';

function makeLog(overrides: Partial<FuelLog> & { id: string; odometer_km: number; liters: number; is_full_tank: boolean }): FuelLog {
  return {
    user_id: 'u1',
    vehicle_id: 'veh-1',
    fill_date: '2026-12-01',
    total_cost: overrides.liters * 45,
    price_per_liter: 45,
    station: null,
    notes: null,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
    ...overrides,
  };
}

describe('computeVehicleFuelSummary (full/partial L/100km semantics)', () => {
  test('computes L/100km only between consecutive full tanks including intermediate partial liters', () => {
    const logs: FuelLog[] = [
      // Leading partial before first full tank -> ignored for L/100km
      makeLog({ id: 'l0', fill_date: '2026-11-25', odometer_km: 9800, liters: 15, is_full_tank: false }),
      // First full tank anchor
      makeLog({ id: 'l1', fill_date: '2026-12-01', odometer_km: 10000, liters: 40, is_full_tank: true }),
      // Intermediate partial fill (+20 L)
      makeLog({ id: 'l2', fill_date: '2026-12-05', odometer_km: 10300, liters: 20, is_full_tank: false }),
      // Closing full tank (+15 L) -> total 35 L over 500 km = 7.00 L/100km
      makeLog({ id: 'l3', fill_date: '2026-12-10', odometer_km: 10500, liters: 15, is_full_tank: true }),
      // Trailing partial after last full tank -> does NOT fabricate an interval
      makeLog({ id: 'l4', fill_date: '2026-12-15', odometer_km: 10700, liters: 12, is_full_tank: false }),
    ];

    const summary = computeVehicleFuelSummary('veh-1', logs);

    expect(summary.logCount).toBe(5);
    expect(summary.totalLiters).toBe(102);
    expect(summary.intervals).toHaveLength(1);
    expect(summary.intervals[0].distanceKm).toBe(500);
    expect(summary.intervals[0].litersUsed).toBe(35);
    expect(summary.intervals[0].partialCount).toBe(1);
    expect(summary.intervals[0].litersPer100Km).toBe(7);
    expect(summary.averageLitersPer100Km).toBe(7);
    expect(summary.lastLitersPer100Km).toBe(7);
  });

  test('returns null L/100km when fewer than two full tanks exist', () => {
    const logs: FuelLog[] = [
      makeLog({ id: 'a', odometer_km: 1000, liters: 30, is_full_tank: true }),
      makeLog({ id: 'b', odometer_km: 1200, liters: 10, is_full_tank: false }),
    ];

    const summary = computeVehicleFuelSummary('veh-1', logs);
    expect(summary.intervals).toHaveLength(0);
    expect(summary.averageLitersPer100Km).toBeNull();
    expect(summary.lastLitersPer100Km).toBeNull();
  });
});
