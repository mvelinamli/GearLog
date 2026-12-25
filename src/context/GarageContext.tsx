import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { assertSupabaseConfigured, supabase } from '../lib/supabase';
import {
  GarageStats,
  MaintenanceInput,
  MaintenanceRecord,
  Vehicle,
  VehicleInput,
} from '../types/models';
import {
  createVehicle,
  deleteVehicle,
  listVehicles,
  updateVehicle,
} from '../services/vehiclesService';
import {
  createMaintenanceRecord,
  deleteMaintenanceRecord,
  listMaintenanceRecords,
  updateMaintenanceRecord,
} from '../services/maintenanceService';
import { computeGarageStats } from '../utils/stats';
import { useAuth } from './AuthContext';

interface GarageContextValue {
  vehicles: Vehicle[];
  records: MaintenanceRecord[];
  stats: GarageStats;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refreshAll: () => Promise<void>;
  addVehicle: (input: VehicleInput) => Promise<Vehicle>;
  editVehicle: (vehicleId: string, input: VehicleInput) => Promise<Vehicle>;
  removeVehicle: (vehicleId: string) => Promise<void>;
  addMaintenance: (input: MaintenanceInput) => Promise<MaintenanceRecord>;
  editMaintenance: (
    recordId: string,
    input: MaintenanceInput
  ) => Promise<MaintenanceRecord>;
  removeMaintenance: (record: MaintenanceRecord) => Promise<void>;
}

const GarageContext = createContext<GarageContextValue | undefined>(undefined);

export function GarageProvider({ children }: { children: React.ReactNode }) {
  const { user, isConfigured } = useAuth();
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [records, setRecords] = useState<MaintenanceRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (!user || !isConfigured) {
        setVehicles([]);
        setRecords([]);
        setError(null);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const [vList, mList] = await Promise.all([
          listVehicles(supabase),
          listMaintenanceRecords(supabase),
        ]);
        setVehicles(vList);
        setRecords(mList);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Veriler yüklenemedi.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user, isConfigured]
  );

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const refreshAll = useCallback(async () => {
    await loadData(true);
  }, [loadData]);

  const requireUser = useCallback(() => {
    assertSupabaseConfigured();
    if (!user) {
      throw new Error('Bu işlem için giriş yapmanız gerekiyor.');
    }
    return user;
  }, [user]);

  const addVehicle = useCallback(
    async (input: VehicleInput): Promise<Vehicle> => {
      const currentUser = requireUser();
      const created = await createVehicle(supabase, currentUser.id, input);
      setVehicles((prev) => [created, ...prev]);
      return created;
    },
    [requireUser]
  );

  const editVehicle = useCallback(
    async (vehicleId: string, input: VehicleInput): Promise<Vehicle> => {
      const currentUser = requireUser();
      const updated = await updateVehicle(supabase, currentUser.id, vehicleId, input);
      setVehicles((prev) => prev.map((v) => (v.id === vehicleId ? updated : v)));
      return updated;
    },
    [requireUser]
  );

  const removeVehicle = useCallback(
    async (vehicleId: string): Promise<void> => {
      const currentUser = requireUser();
      await deleteVehicle(supabase, currentUser.id, vehicleId);
      setVehicles((prev) => prev.filter((v) => v.id !== vehicleId));
      setRecords((prev) => prev.filter((r) => r.vehicle_id !== vehicleId));
    },
    [requireUser]
  );

  const addMaintenance = useCallback(
    async (input: MaintenanceInput): Promise<MaintenanceRecord> => {
      const currentUser = requireUser();
      const created = await createMaintenanceRecord(supabase, currentUser.id, input);
      setRecords((prev) =>
        [created, ...prev].sort((a, b) =>
          b.maintenance_date.localeCompare(a.maintenance_date)
        )
      );

      // Update vehicle mileage automatically if service mileage is higher
      if (input.mileage_at_service !== undefined && input.mileage_at_service !== null) {
        const target = vehicles.find((v) => v.id === input.vehicle_id);
        if (target && input.mileage_at_service > target.mileage) {
          try {
            const updatedVehicle = await updateVehicle(
              supabase,
              currentUser.id,
              target.id,
              {
                vehicle_type: target.vehicle_type,
                make: target.make,
                model: target.model,
                year: target.year,
                plate: target.plate,
                mileage: input.mileage_at_service,
                notes: target.notes,
              }
            );
            setVehicles((prev) =>
              prev.map((v) => (v.id === target.id ? updatedVehicle : v))
            );
          } catch {
            // Non-blocking mileage sync
          }
        }
      }

      return created;
    },
    [requireUser, vehicles]
  );

  const editMaintenance = useCallback(
    async (recordId: string, input: MaintenanceInput): Promise<MaintenanceRecord> => {
      const currentUser = requireUser();
      const updated = await updateMaintenanceRecord(
        supabase,
        currentUser.id,
        recordId,
        input
      );
      setRecords((prev) =>
        prev
          .map((r) => (r.id === recordId ? updated : r))
          .sort((a, b) => b.maintenance_date.localeCompare(a.maintenance_date))
      );
      return updated;
    },
    [requireUser]
  );

  const removeMaintenance = useCallback(
    async (record: MaintenanceRecord): Promise<void> => {
      const currentUser = requireUser();
      await deleteMaintenanceRecord(
        supabase,
        currentUser.id,
        record.id,
        record.invoice_path
      );
      setRecords((prev) => prev.filter((r) => r.id !== record.id));
    },
    [requireUser]
  );

  const stats = useMemo(
    () => computeGarageStats(vehicles, records),
    [vehicles, records]
  );

  const value = useMemo<GarageContextValue>(
    () => ({
      vehicles,
      records,
      stats,
      loading,
      refreshing,
      error,
      refreshAll,
      addVehicle,
      editVehicle,
      removeVehicle,
      addMaintenance,
      editMaintenance,
      removeMaintenance,
    }),
    [
      vehicles,
      records,
      stats,
      loading,
      refreshing,
      error,
      refreshAll,
      addVehicle,
      editVehicle,
      removeVehicle,
      addMaintenance,
      editMaintenance,
      removeMaintenance,
    ]
  );

  return <GarageContext.Provider value={value}>{children}</GarageContext.Provider>;
}

export function useGarage(): GarageContextValue {
  const ctx = useContext(GarageContext);
  if (!ctx) {
    throw new Error('useGarage must be used within a GarageProvider');
  }
  return ctx;
}
