import {
  GarageStats,
  MaintenanceRecord,
  MaintenanceReminder,
  ReminderStatus,
  SpendByCategory,
  SpendByMonth,
  SpendByVehicle,
  Vehicle,
} from '../types/models';
import { formatMonthTR, isValidIsoDate } from './formatters';

const UPCOMING_DAYS_THRESHOLD = 30;
const UPCOMING_KM_THRESHOLD = 1000;

function diffDays(targetIso: string, referenceDate: Date): number | null {
  if (!isValidIsoDate(targetIso)) return null;
  const [y, m, d] = targetIso.split('-').map(Number);
  const targetUtc = Date.UTC(y, m - 1, d);
  const refUtc = Date.UTC(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  return Math.round((targetUtc - refUtc) / (1000 * 60 * 60 * 24));
}

export function evaluateReminderStatus(
  daysRemaining: number | null,
  kmRemaining: number | null
): ReminderStatus {
  if (
    (daysRemaining !== null && daysRemaining < 0) ||
    (kmRemaining !== null && kmRemaining <= 0)
  ) {
    return 'overdue';
  }
  if (
    (daysRemaining !== null && daysRemaining <= UPCOMING_DAYS_THRESHOLD) ||
    (kmRemaining !== null && kmRemaining <= UPCOMING_KM_THRESHOLD)
  ) {
    return 'upcoming';
  }
  return 'ok';
}

export function buildVehicleLabel(vehicle: Pick<Vehicle, 'make' | 'model' | 'plate'>): string {
  const base = `${vehicle.make} ${vehicle.model}`.trim();
  return vehicle.plate ? `${base} (${vehicle.plate})` : base;
}

export function computeGarageStats(
  vehicles: Vehicle[],
  records: MaintenanceRecord[],
  referenceDate: Date = new Date()
): GarageStats {
  const vehicleMap = new Map<string, Vehicle>();
  let carCount = 0;
  let motorcycleCount = 0;

  for (const v of vehicles) {
    vehicleMap.set(v.id, v);
    if (v.vehicle_type === 'car') carCount += 1;
    else if (v.vehicle_type === 'motorcycle') motorcycleCount += 1;
  }

  let totalSpend = 0;
  const vehicleTotals = new Map<string, { total: number; count: number }>();
  const typeTotals = new Map<string, { total: number; count: number }>();
  const monthTotals = new Map<string, { total: number; count: number }>();
  const reminders: MaintenanceReminder[] = [];

  for (const rec of records) {
    const cost = Number(rec.cost) || 0;
    totalSpend += cost;

    const vAgg = vehicleTotals.get(rec.vehicle_id) ?? { total: 0, count: 0 };
    vAgg.total += cost;
    vAgg.count += 1;
    vehicleTotals.set(rec.vehicle_id, vAgg);

    const tKey = rec.maintenance_type.trim() || 'Diğer';
    const tAgg = typeTotals.get(tKey) ?? { total: 0, count: 0 };
    tAgg.total += cost;
    tAgg.count += 1;
    typeTotals.set(tKey, tAgg);

    if (rec.maintenance_date && rec.maintenance_date.length >= 7) {
      const mKey = rec.maintenance_date.slice(0, 7);
      const mAgg = monthTotals.get(mKey) ?? { total: 0, count: 0 };
      mAgg.total += cost;
      mAgg.count += 1;
      monthTotals.set(mKey, mAgg);
    }

    if (rec.next_service_date || rec.next_service_km !== null) {
      const vehicle = vehicleMap.get(rec.vehicle_id);
      if (vehicle) {
        const daysRemaining = rec.next_service_date
          ? diffDays(rec.next_service_date, referenceDate)
          : null;
        const kmRemaining =
          rec.next_service_km !== null ? rec.next_service_km - vehicle.mileage : null;
        const status = evaluateReminderStatus(daysRemaining, kmRemaining);

        reminders.push({
          recordId: rec.id,
          vehicleId: vehicle.id,
          vehicleLabel: buildVehicleLabel(vehicle),
          vehicleType: vehicle.vehicle_type,
          maintenanceType: rec.maintenance_type,
          nextServiceDate: rec.next_service_date,
          nextServiceKm: rec.next_service_km,
          daysRemaining,
          kmRemaining,
          status,
        });
      }
    }
  }

  const statusOrder: Record<ReminderStatus, number> = {
    overdue: 0,
    upcoming: 1,
    ok: 2,
  };

  reminders.sort((a, b) => {
    if (statusOrder[a.status] !== statusOrder[b.status]) {
      return statusOrder[a.status] - statusOrder[b.status];
    }
    const aDays = a.daysRemaining ?? Number.MAX_SAFE_INTEGER;
    const bDays = b.daysRemaining ?? Number.MAX_SAFE_INTEGER;
    if (aDays !== bDays) return aDays - bDays;
    const aKm = a.kmRemaining ?? Number.MAX_SAFE_INTEGER;
    const bKm = b.kmRemaining ?? Number.MAX_SAFE_INTEGER;
    return aKm - bKm;
  });

  const spendByVehicle: SpendByVehicle[] = vehicles
    .map((v) => {
      const agg = vehicleTotals.get(v.id) ?? { total: 0, count: 0 };
      return {
        vehicleId: v.id,
        label: buildVehicleLabel(v),
        vehicleType: v.vehicle_type,
        total: agg.total,
        count: agg.count,
        percentage: totalSpend > 0 ? Math.round((agg.total / totalSpend) * 100) : 0,
      };
    })
    .sort((a, b) => b.total - a.total);

  const spendByType: SpendByCategory[] = Array.from(typeTotals.entries())
    .map(([label, agg]) => ({
      label,
      total: agg.total,
      count: agg.count,
      percentage: totalSpend > 0 ? Math.round((agg.total / totalSpend) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const spendByMonth: SpendByMonth[] = Array.from(monthTotals.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 6)
    .map(([monthKey, agg]) => ({
      monthKey,
      label: formatMonthTR(monthKey),
      total: agg.total,
      count: agg.count,
    }));

  const overdueCount = reminders.filter((r) => r.status === 'overdue').length;
  const upcomingCount = reminders.filter((r) => r.status === 'upcoming').length;

  return {
    totalVehicles: vehicles.length,
    carCount,
    motorcycleCount,
    totalRecords: records.length,
    totalSpend,
    averageRecordCost: records.length > 0 ? totalSpend / records.length : 0,
    overdueCount,
    upcomingCount,
    spendByVehicle,
    spendByType,
    spendByMonth,
    reminders,
  };
}
