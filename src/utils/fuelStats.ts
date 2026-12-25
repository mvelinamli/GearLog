import {
  FuelConsumptionInterval,
  FuelLog,
  VehicleFuelSummary,
} from '../types/models';

/**
 * Computes L/100km consumption ONLY between consecutive full-tank fill-ups,
 * accurately including any intermediate partial tank fill liters inside the
 * closing full-tank interval.
 *
 * Logs before the first full tank or partial logs after the last full tank
 * do not produce fabricated L/100km estimates.
 */
export function computeVehicleFuelSummary(
  vehicleId: string,
  allLogs: FuelLog[]
): VehicleFuelSummary {
  const logs = allLogs
    .filter((l) => l.vehicle_id === vehicleId)
    .slice()
    .sort((a, b) => {
      if (a.odometer_km !== b.odometer_km) {
        return a.odometer_km - b.odometer_km;
      }
      if (a.fill_date !== b.fill_date) {
        return a.fill_date.localeCompare(b.fill_date);
      }
      return a.created_at.localeCompare(b.created_at);
    });

  let totalLiters = 0;
  let totalFuelCost = 0;
  for (const log of logs) {
    totalLiters += Number(log.liters) || 0;
    totalFuelCost += Number(log.total_cost) || 0;
  }

  const intervals: FuelConsumptionInterval[] = [];
  let anchorFull: FuelLog | null = null;
  let accumulatedLiters = 0;
  let partialCount = 0;

  for (const log of logs) {
    const liters = Number(log.liters) || 0;

    if (!anchorFull) {
      if (log.is_full_tank) {
        anchorFull = log;
        accumulatedLiters = 0;
        partialCount = 0;
      }
      continue;
    }

    accumulatedLiters += liters;

    if (!log.is_full_tank) {
      partialCount += 1;
      continue;
    }

    // Closing full tank reached
    const distanceKm = log.odometer_km - anchorFull.odometer_km;
    if (distanceKm > 0 && accumulatedLiters > 0) {
      const litersPer100Km = Number(
        ((accumulatedLiters / distanceKm) * 100).toFixed(2)
      );
      intervals.push({
        startLogId: anchorFull.id,
        endLogId: log.id,
        startDate: anchorFull.fill_date,
        endDate: log.fill_date,
        distanceKm,
        litersUsed: Number(accumulatedLiters.toFixed(3)),
        litersPer100Km,
        partialCount,
      });
    }

    // Advance anchor to this full tank
    anchorFull = log;
    accumulatedLiters = 0;
    partialCount = 0;
  }

  let averageLitersPer100Km: number | null = null;
  if (intervals.length > 0) {
    const totalDist = intervals.reduce((s, i) => s + i.distanceKm, 0);
    const totalUsed = intervals.reduce((s, i) => s + i.litersUsed, 0);
    if (totalDist > 0) {
      averageLitersPer100Km = Number(((totalUsed / totalDist) * 100).toFixed(2));
    }
  }

  const lastLitersPer100Km =
    intervals.length > 0
      ? intervals[intervals.length - 1].litersPer100Km
      : null;

  return {
    vehicleId,
    totalLiters: Number(totalLiters.toFixed(2)),
    totalFuelCost: Number(totalFuelCost.toFixed(2)),
    logCount: logs.length,
    averageLitersPer100Km,
    lastLitersPer100Km,
    intervals,
  };
}
