import {
  COST_CATEGORY_LABELS,
  DOCUMENT_TYPE_LABELS,
  inferCostCategory,
  resolveServiceCategoryId,
} from '../constants/maintenance';
import {
  CostCategory,
  FuelLog,
  GarageStats,
  MaintenanceRecord,
  MaintenanceReminder,
  ReminderStatus,
  ReminderThresholds,
  SpendByCategory,
  SpendByMonth,
  SpendByVehicle,
  Vehicle,
  VehicleDocument,
} from '../types/models';
import { formatMonthTR, isValidIsoDate } from './formatters';

export const DEFAULT_REMINDER_THRESHOLDS: ReminderThresholds = {
  daysThreshold: 30,
  kmThreshold: 1000,
};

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
  kmRemaining: number | null,
  thresholds: ReminderThresholds = DEFAULT_REMINDER_THRESHOLDS
): ReminderStatus {
  if (
    (daysRemaining !== null && daysRemaining < 0) ||
    (kmRemaining !== null && kmRemaining <= 0)
  ) {
    return 'overdue';
  }
  if (
    (daysRemaining !== null && daysRemaining <= thresholds.daysThreshold) ||
    (kmRemaining !== null && kmRemaining <= thresholds.kmThreshold)
  ) {
    return 'upcoming';
  }
  return 'ok';
}

export function buildVehicleLabel(
  vehicle: Pick<Vehicle, 'make' | 'model' | 'plate'>
): string {
  const base = `${vehicle.make} ${vehicle.model}`.trim();
  return vehicle.plate ? `${base} (${vehicle.plate})` : base;
}

function compareRecency(a: MaintenanceRecord, b: MaintenanceRecord): number {
  const dateDiff = a.maintenance_date.localeCompare(b.maintenance_date);
  if (dateDiff !== 0) return dateDiff;
  const kmA = a.mileage_at_service ?? -1;
  const kmB = b.mileage_at_service ?? -1;
  if (kmA !== kmB) return kmA - kmB;
  return a.created_at.localeCompare(b.created_at);
}

/**
 * Selects only the latest record per (vehicle_id, service_category_id) cycle.
 * Thus, a newer service in the same vehicle + service category supersedes older
 * reminders for that cycle, without suppressing unrelated services or vehicles.
 */
export function selectActiveServiceCycles(
  records: MaintenanceRecord[]
): Map<string, MaintenanceRecord> {
  const latestByCycle = new Map<string, MaintenanceRecord>();
  for (const rec of records) {
    const categoryId = resolveServiceCategoryId(
      rec.service_category_id,
      rec.maintenance_type
    );
    const key = `${rec.vehicle_id}::${categoryId}`;
    const existing = latestByCycle.get(key);
    if (!existing || compareRecency(existing, rec) < 0) {
      latestByCycle.set(key, rec);
    }
  }
  return latestByCycle;
}

export function computeGarageStats(
  vehicles: Vehicle[],
  records: MaintenanceRecord[],
  referenceDate: Date = new Date(),
  options?: {
    fuelLogs?: FuelLog[];
    documents?: VehicleDocument[];
    thresholds?: ReminderThresholds;
  }
): GarageStats {
  const fuelLogs = options?.fuelLogs ?? [];
  const documents = options?.documents ?? [];
  const thresholds = options?.thresholds ?? DEFAULT_REMINDER_THRESHOLDS;

  const vehicleMap = new Map<string, Vehicle>();
  let carCount = 0;
  let motorcycleCount = 0;

  for (const v of vehicles) {
    vehicleMap.set(v.id, v);
    if (v.vehicle_type === 'car') carCount += 1;
    else if (v.vehicle_type === 'motorcycle') motorcycleCount += 1;
  }

  let totalMaintenanceSpend = 0;
  let totalFuelSpend = 0;
  let totalDocumentSpend = 0;

  const vehicleTotals = new Map<
    string,
    { maintenance: number; fuel: number; document: number; count: number }
  >();
  const typeTotals = new Map<string, { total: number; count: number }>();
  const costCategoryTotals = new Map<string, { total: number; count: number }>();
  const monthTotals = new Map<string, { total: number; count: number }>();

  const bumpVehicle = (
    vehicleId: string,
    bucket: 'maintenance' | 'fuel' | 'document',
    amount: number
  ) => {
    const agg = vehicleTotals.get(vehicleId) ?? {
      maintenance: 0,
      fuel: 0,
      document: 0,
      count: 0,
    };
    agg[bucket] += amount;
    agg.count += 1;
    vehicleTotals.set(vehicleId, agg);
  };

  const bumpMonth = (dateStr: string | null | undefined, amount: number) => {
    if (!dateStr || dateStr.length < 7) return;
    const mKey = dateStr.slice(0, 7);
    const agg = monthTotals.get(mKey) ?? { total: 0, count: 0 };
    agg.total += amount;
    agg.count += 1;
    monthTotals.set(mKey, agg);
  };

  const bumpCostCategory = (label: string, amount: number) => {
    const agg = costCategoryTotals.get(label) ?? { total: 0, count: 0 };
    agg.total += amount;
    agg.count += 1;
    costCategoryTotals.set(label, agg);
  };

  for (const rec of records) {
    const cost = Number(rec.cost) || 0;
    totalMaintenanceSpend += cost;
    bumpVehicle(rec.vehicle_id, 'maintenance', cost);
    bumpMonth(rec.maintenance_date, cost);

    const tKey = rec.maintenance_type.trim() || 'Diğer';
    const tAgg = typeTotals.get(tKey) ?? { total: 0, count: 0 };
    tAgg.total += cost;
    tAgg.count += 1;
    typeTotals.set(tKey, tAgg);

    const catId = resolveServiceCategoryId(
      rec.service_category_id,
      rec.maintenance_type
    );
    const costCat: CostCategory = inferCostCategory(rec.cost_category, catId);
    bumpCostCategory(COST_CATEGORY_LABELS[costCat], cost);
  }

  for (const fuel of fuelLogs) {
    const cost = Number(fuel.total_cost) || 0;
    totalFuelSpend += cost;
    bumpVehicle(fuel.vehicle_id, 'fuel', cost);
    bumpMonth(fuel.fill_date, cost);
    bumpCostCategory('Yakıt', cost);
  }

  for (const doc of documents) {
    if (!doc.include_in_tco) continue;
    const cost = Number(doc.cost) || 0;
    if (cost <= 0) continue;
    totalDocumentSpend += cost;
    bumpVehicle(doc.vehicle_id, 'document', cost);
    bumpMonth(doc.start_date ?? doc.created_at, cost);
    bumpCostCategory(DOCUMENT_TYPE_LABELS[doc.doc_type] ?? 'Belge', cost);
  }

  const totalSpend = totalMaintenanceSpend + totalFuelSpend + totalDocumentSpend;

  // Build maintenance reminders strictly from latest cycle per (vehicle_id, service_category_id)
  const reminders: MaintenanceReminder[] = [];
  const latestCycles = selectActiveServiceCycles(records);

  for (const rec of latestCycles.values()) {
    if (!rec.next_service_date && rec.next_service_km === null) {
      continue;
    }
    const vehicle = vehicleMap.get(rec.vehicle_id);
    if (!vehicle) continue;

    const categoryId = resolveServiceCategoryId(
      rec.service_category_id,
      rec.maintenance_type
    );
    const daysRemaining = rec.next_service_date
      ? diffDays(rec.next_service_date, referenceDate)
      : null;
    const kmRemaining =
      rec.next_service_km !== null ? rec.next_service_km - vehicle.mileage : null;
    const status = evaluateReminderStatus(daysRemaining, kmRemaining, thresholds);

    reminders.push({
      recordId: rec.id,
      source: 'maintenance',
      vehicleId: vehicle.id,
      vehicleLabel: buildVehicleLabel(vehicle),
      vehicleType: vehicle.vehicle_type,
      maintenanceType: rec.maintenance_type,
      serviceCategoryId: categoryId,
      nextServiceDate: rec.next_service_date,
      nextServiceKm: rec.next_service_km,
      daysRemaining,
      kmRemaining,
      status,
    });
  }

  // Document expiry reminders
  for (const doc of documents) {
    if (!doc.expiry_date) continue;
    const vehicle = vehicleMap.get(doc.vehicle_id);
    if (!vehicle) continue;

    const daysRemaining = diffDays(doc.expiry_date, referenceDate);
    const status = evaluateReminderStatus(daysRemaining, null, thresholds);

    reminders.push({
      recordId: doc.id,
      source: 'document',
      vehicleId: vehicle.id,
      vehicleLabel: buildVehicleLabel(vehicle),
      vehicleType: vehicle.vehicle_type,
      maintenanceType: `${DOCUMENT_TYPE_LABELS[doc.doc_type]}: ${doc.title}`,
      serviceCategoryId: `doc:${doc.doc_type}`,
      nextServiceDate: doc.expiry_date,
      nextServiceKm: null,
      daysRemaining,
      kmRemaining: null,
      status,
    });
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
      const agg = vehicleTotals.get(v.id) ?? {
        maintenance: 0,
        fuel: 0,
        document: 0,
        count: 0,
      };
      const total = agg.maintenance + agg.fuel + agg.document;
      return {
        vehicleId: v.id,
        label: buildVehicleLabel(v),
        vehicleType: v.vehicle_type,
        total,
        maintenanceTotal: agg.maintenance,
        fuelTotal: agg.fuel,
        documentTotal: agg.document,
        count: agg.count,
        percentage: totalSpend > 0 ? Math.round((total / totalSpend) * 100) : 0,
      };
    })
    .sort((a, b) => b.total - a.total);

  const spendByType: SpendByCategory[] = Array.from(typeTotals.entries())
    .map(([label, agg]) => ({
      label,
      total: agg.total,
      count: agg.count,
      percentage:
        totalMaintenanceSpend > 0
          ? Math.round((agg.total / totalMaintenanceSpend) * 100)
          : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const spendByCostCategory: SpendByCategory[] = Array.from(
    costCategoryTotals.entries()
  )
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
    totalFuelLogs: fuelLogs.length,
    totalDocuments: documents.length,
    totalSpend,
    totalMaintenanceSpend,
    totalFuelSpend,
    totalDocumentSpend,
    averageRecordCost:
      records.length > 0 ? totalMaintenanceSpend / records.length : 0,
    overdueCount,
    upcomingCount,
    spendByVehicle,
    spendByType,
    spendByCostCategory,
    spendByMonth,
    reminders,
  };
}
