import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import {
  applyPendingQueueOverlay,
  enqueueMutation,
  flushOfflineQueue,
  generateClientRequestId,
  generateUuidV4,
  isLikelyNetworkError,
  isVersionConflictError,
  loadConflicts,
  loadQueue,
  loadUserCache,
  recordConflict,
  removeConflict,
  saveUserCache,
} from '../lib/offlineQueue';
import { assertSupabaseConfigured, supabase } from '../lib/supabase';
import {
  createVehicleDocument,
  deleteVehicleDocument,
  getVehicleDocumentById,
  listVehicleDocuments,
  updateVehicleDocument,
} from '../services/documentsService';
import {
  createFuelLog,
  deleteFuelLog,
  getFuelLogById,
  listFuelLogs,
  updateFuelLog,
} from '../services/fuelService';
import {
  createMaintenanceRecord,
  deleteMaintenanceRecord,
  getMaintenanceRecordById,
  listMaintenanceRecords,
  updateMaintenanceRecord,
} from '../services/maintenanceService';
import {
  checkForegroundKmReminders,
  clearScheduledNotificationsForUser,
  DEFAULT_NOTIFICATION_SETTINGS,
  loadNotificationSettings,
  saveNotificationSettings,
  syncLocalDateNotifications,
} from '../services/notificationsService';
import { uploadInvoicePhoto } from '../services/storageService';
import {
  createServiceTemplate,
  deleteServiceTemplate,
  listServiceTemplates,
  updateServiceTemplate,
} from '../services/templatesService';
import {
  advanceVehicleMileage,
  correctVehicleMileage,
  createVehicle,
  deleteVehicle,
  getVehicleById,
  listVehicles,
  updateVehicle,
} from '../services/vehiclesService';
import {
  FuelLog,
  FuelLogInput,
  GarageStats,
  MaintenanceInput,
  MaintenanceRecord,
  NotificationSettings,
  OfflineQueueItem,
  ServiceTemplate,
  ServiceTemplateInput,
  SyncConflict,
  Vehicle,
  VehicleDocument,
  VehicleDocumentInput,
  VehicleInput,
} from '../types/models';
import { computeGarageStats } from '../utils/stats';
import { useAuth } from './AuthContext';

interface GarageContextValue {
  vehicles: Vehicle[];
  records: MaintenanceRecord[];
  documents: VehicleDocument[];
  fuelLogs: FuelLog[];
  templates: ServiceTemplate[];
  stats: GarageStats;
  notificationSettings: NotificationSettings;
  pendingQueueCount: number;
  conflicts: SyncConflict[];
  isOfflineMode: boolean;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refreshAll: () => Promise<void>;
  syncPendingQueue: () => Promise<number>;
  resolveConflict: (
    conflictId: string,
    strategy: 'keepLocal' | 'keepServer'
  ) => Promise<void>;
  updateNotificationSettings: (next: NotificationSettings) => Promise<void>;
  addVehicle: (input: VehicleInput) => Promise<Vehicle>;
  editVehicle: (vehicleId: string, input: VehicleInput) => Promise<Vehicle>;
  quickAdvanceMileage: (
    vehicleId: string,
    candidateMileage: number
  ) => Promise<Vehicle>;
  correctMileage: (
    vehicleId: string,
    newMileage: number,
    reason: string,
    expectedVersion?: number
  ) => Promise<Vehicle>;
  removeVehicle: (vehicleId: string) => Promise<void>;
  addMaintenance: (input: MaintenanceInput) => Promise<MaintenanceRecord>;
  editMaintenance: (
    recordId: string,
    input: MaintenanceInput
  ) => Promise<MaintenanceRecord>;
  removeMaintenance: (record: MaintenanceRecord) => Promise<void>;
  addDocument: (input: VehicleDocumentInput) => Promise<VehicleDocument>;
  editDocument: (
    docId: string,
    input: VehicleDocumentInput
  ) => Promise<VehicleDocument>;
  removeDocument: (doc: VehicleDocument) => Promise<void>;
  addFuelLog: (input: FuelLogInput) => Promise<FuelLog>;
  editFuelLog: (logId: string, input: FuelLogInput) => Promise<FuelLog>;
  removeFuelLog: (log: FuelLog) => Promise<void>;
  addTemplate: (input: ServiceTemplateInput) => Promise<ServiceTemplate>;
  editTemplate: (
    templateId: string,
    input: ServiceTemplateInput
  ) => Promise<ServiceTemplate>;
  removeTemplate: (templateId: string) => Promise<void>;
}

const GarageContext = createContext<GarageContextValue | undefined>(undefined);

function isMissingTableError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  return (
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('42p01')
  );
}

export function GarageProvider({ children }: { children: React.ReactNode }) {
  const { user, isConfigured } = useAuth();
  const activeUserIdRef = useRef<string | null>(user?.id ?? null);
  const prevUserIdRef = useRef<string | null>(user?.id ?? null);
  activeUserIdRef.current = user?.id ?? null;

  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [records, setRecords] = useState<MaintenanceRecord[]>([]);
  const [documents, setDocuments] = useState<VehicleDocument[]>([]);
  const [fuelLogs, setFuelLogs] = useState<FuelLog[]>([]);
  const [templates, setTemplates] = useState<ServiceTemplate[]>([]);
  const [notificationSettings, setNotificationSettings] =
    useState<NotificationSettings>(DEFAULT_NOTIFICATION_SETTINGS);
  const [pendingQueueCount, setPendingQueueCount] = useState<number>(0);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [isOfflineMode, setIsOfflineMode] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Immediately clear state and cancel previous user's scheduled notifications on sign-out / switch
  useEffect(() => {
    const prevUid = prevUserIdRef.current;
    const nextUid = user?.id ?? null;
    if (prevUid && prevUid !== nextUid) {
      setVehicles([]);
      setRecords([]);
      setDocuments([]);
      setFuelLogs([]);
      setTemplates([]);
      setPendingQueueCount(0);
      setConflicts([]);
      setIsOfflineMode(false);
      setError(null);
      void clearScheduledNotificationsForUser(prevUid);
    }
    prevUserIdRef.current = nextUid;
  }, [user?.id]);

  const persistAndReschedule = useCallback(
    async (
      uid: string,
      next: {
        vehicles: Vehicle[];
        records: MaintenanceRecord[];
        documents: VehicleDocument[];
        fuelLogs: FuelLog[];
        templates: ServiceTemplate[];
      },
      notifSettings: NotificationSettings
    ) => {
      if (activeUserIdRef.current !== uid) return;
      await saveUserCache(uid, {
        ...next,
        updatedAt: new Date().toISOString(),
      }).catch(() => {});

      if (activeUserIdRef.current !== uid) return;
      const computed = computeGarageStats(next.vehicles, next.records, new Date(), {
        fuelLogs: next.fuelLogs,
        documents: next.documents,
        thresholds: {
          daysThreshold: notifSettings.daysThreshold,
          kmThreshold: notifSettings.kmThreshold,
        },
      });
      await syncLocalDateNotifications(uid, computed.reminders, notifSettings);
      await checkForegroundKmReminders(uid, computed.reminders, notifSettings);
    },
    []
  );

  const executeQueuedItem = useCallback(async (item: OfflineQueueItem) => {
    const uid = item.userId;
    let uploadedPath: string | null = null;

    if (item.attachment) {
      uploadedPath = await uploadInvoicePhoto(supabase, {
        userId: uid,
        vehicleId: item.attachment.vehicleId,
        localUri: item.attachment.localUri,
        base64: item.attachment.base64,
        mimeType: item.attachment.mimeType,
        prefix: item.entity === 'document' ? 'belge' : 'fatura',
        deterministicKey: item.clientRequestId,
      });
    }

    const payload = { ...(item.payload ?? {}) };
    if (uploadedPath) {
      if (item.entity === 'document') payload.document_path = uploadedPath;
      else if (item.entity === 'maintenance') payload.invoice_path = uploadedPath;
    }

    if (item.entity === 'vehicle') {
      if (item.action === 'create') {
        await createVehicle(supabase, uid, {
          ...(payload as unknown as VehicleInput),
          id: item.entityId,
          client_request_id: item.clientRequestId,
        });
      } else if (item.action === 'update' && item.entityId) {
        await updateVehicle(supabase, uid, item.entityId, {
          ...(payload as unknown as VehicleInput),
          expected_version: item.expectedVersion,
          last_mutation_id: item.clientRequestId,
        });
      } else if (item.action === 'advance_mileage' && item.entityId) {
        const candidate = Number(payload.candidateMileage) || 0;
        await advanceVehicleMileage(supabase, item.entityId, candidate);
      } else if (item.action === 'delete' && item.entityId) {
        await deleteVehicle(supabase, uid, item.entityId, item.expectedVersion);
      }
    } else if (item.entity === 'maintenance') {
      if (item.action === 'create') {
        await createMaintenanceRecord(supabase, uid, {
          ...(payload as unknown as MaintenanceInput),
          id: item.entityId,
          client_request_id: item.clientRequestId,
        });
      } else if (item.action === 'update' && item.entityId) {
        await updateMaintenanceRecord(supabase, uid, item.entityId, {
          ...(payload as unknown as MaintenanceInput),
          expected_version: item.expectedVersion,
          last_mutation_id: item.clientRequestId,
        });
      } else if (item.action === 'delete' && item.entityId) {
        await deleteMaintenanceRecord(
          supabase,
          uid,
          item.entityId,
          undefined,
          item.expectedVersion
        );
      }
    } else if (item.entity === 'document') {
      if (item.action === 'create') {
        await createVehicleDocument(supabase, uid, {
          ...(payload as unknown as VehicleDocumentInput),
          id: item.entityId,
          client_request_id: item.clientRequestId,
        });
      } else if (item.action === 'update' && item.entityId) {
        await updateVehicleDocument(supabase, uid, item.entityId, {
          ...(payload as unknown as VehicleDocumentInput),
          expected_version: item.expectedVersion,
          last_mutation_id: item.clientRequestId,
        });
      } else if (item.action === 'delete' && item.entityId) {
        await deleteVehicleDocument(
          supabase,
          uid,
          item.entityId,
          undefined,
          item.expectedVersion
        );
      }
    } else if (item.entity === 'fuel') {
      if (item.action === 'create') {
        await createFuelLog(supabase, uid, {
          ...(payload as unknown as FuelLogInput),
          id: item.entityId,
          client_request_id: item.clientRequestId,
        });
      } else if (item.action === 'update' && item.entityId) {
        await updateFuelLog(supabase, uid, item.entityId, {
          ...(payload as unknown as FuelLogInput),
          expected_version: item.expectedVersion,
          last_mutation_id: item.clientRequestId,
        });
      } else if (item.action === 'delete' && item.entityId) {
        await deleteFuelLog(supabase, uid, item.entityId, item.expectedVersion);
      }
    } else if (item.entity === 'template') {
      if (item.action === 'create') {
        await createServiceTemplate(supabase, uid, {
          ...(payload as unknown as ServiceTemplateInput),
          id: item.entityId,
          client_request_id: item.clientRequestId,
        });
      } else if (item.action === 'update' && item.entityId) {
        await updateServiceTemplate(supabase, uid, item.entityId, {
          ...(payload as unknown as ServiceTemplateInput),
          expected_version: item.expectedVersion,
          last_mutation_id: item.clientRequestId,
        });
      } else if (item.action === 'delete' && item.entityId) {
        await deleteServiceTemplate(supabase, uid, item.entityId);
      }
    }
  }, []);

  const fetchServerSnapshot = useCallback(
    async (
      entity: OfflineQueueItem['entity'],
      entityId: string
    ): Promise<Record<string, unknown> | null> => {
      if (entity === 'vehicle') {
        return (await getVehicleById(supabase, entityId)) as unknown as Record<
          string,
          unknown
        > | null;
      }
      if (entity === 'maintenance') {
        return (await getMaintenanceRecordById(
          supabase,
          entityId
        )) as unknown as Record<string, unknown> | null;
      }
      if (entity === 'document') {
        return (await getVehicleDocumentById(
          supabase,
          entityId
        )) as unknown as Record<string, unknown> | null;
      }
      if (entity === 'fuel') {
        return (await getFuelLogById(supabase, entityId)) as unknown as Record<
          string,
          unknown
        > | null;
      }
      return null;
    },
    []
  );

  const syncPendingQueue = useCallback(async (): Promise<number> => {
    const uid = activeUserIdRef.current;
    if (!uid || !isConfigured) return 0;

    const summary = await flushOfflineQueue(uid, {
      getCurrentUserId: () => activeUserIdRef.current,
      executeItem: executeQueuedItem,
      fetchServerSnapshot,
    });

    if (activeUserIdRef.current !== uid) return 0;
    setPendingQueueCount(summary.remaining);
    const updatedConflicts = await loadConflicts(uid);
    if (activeUserIdRef.current !== uid) return 0;
    setConflicts(updatedConflicts);
    return summary.processed;
  }, [executeQueuedItem, fetchServerSnapshot, isConfigured]);

  const loadData = useCallback(
    async (isRefresh = false) => {
      const uid = user?.id ?? null;
      if (!uid || !isConfigured) {
        setVehicles([]);
        setRecords([]);
        setDocuments([]);
        setFuelLogs([]);
        setTemplates([]);
        setPendingQueueCount(0);
        setConflicts([]);
        setIsOfflineMode(false);
        setError(null);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);

      // 1. Load local cache + queue + conflicts + notification settings (offline-first with pending overlay)
      const [cached, initialQueue, savedConflicts, savedNotif] =
        await Promise.all([
          loadUserCache(uid),
          loadQueue(uid),
          loadConflicts(uid),
          loadNotificationSettings(uid),
        ]);

      if (activeUserIdRef.current !== uid) return;

      setPendingQueueCount(initialQueue.length);
      setConflicts(savedConflicts);
      setNotificationSettings(savedNotif);

      if (cached && !isRefresh) {
        const overlaid = applyPendingQueueOverlay(cached, initialQueue);
        setVehicles(overlaid.vehicles);
        setRecords(overlaid.records);
        setDocuments(overlaid.documents);
        setFuelLogs(overlaid.fuelLogs);
        setTemplates(overlaid.templates);
      }

      // 2. Flush queue, fetch fresh server snapshot, and replay any remaining pending queue overlay!
      try {
        if (initialQueue.length > 0) {
          await syncPendingQueue();
        }
        if (activeUserIdRef.current !== uid) return;

        const [vList, mList, dList, fList, tList] = await Promise.all([
          listVehicles(supabase),
          listMaintenanceRecords(supabase),
          listVehicleDocuments(supabase).catch((e) =>
            isMissingTableError(e) ? [] : Promise.reject(e)
          ),
          listFuelLogs(supabase).catch((e) =>
            isMissingTableError(e) ? [] : Promise.reject(e)
          ),
          listServiceTemplates(supabase).catch((e) =>
            isMissingTableError(e) ? [] : Promise.reject(e)
          ),
        ]);

        if (activeUserIdRef.current !== uid) return;

        const remainingQueue = await loadQueue(uid);
        if (activeUserIdRef.current !== uid) return;

        const merged = applyPendingQueueOverlay(
          {
            vehicles: vList,
            records: mList,
            documents: dList,
            fuelLogs: fList,
            templates: tList,
          },
          remainingQueue
        );

        setVehicles(merged.vehicles);
        setRecords(merged.records);
        setDocuments(merged.documents);
        setFuelLogs(merged.fuelLogs);
        setTemplates(merged.templates);
        setPendingQueueCount(remainingQueue.length);
        setIsOfflineMode(false);

        await persistAndReschedule(uid, merged, savedNotif);
      } catch (err) {
        if (activeUserIdRef.current !== uid) return;
        if (isLikelyNetworkError(err)) {
          setIsOfflineMode(true);
          setError(
            'Çevrimdışı mod: Önbellekteki veriler ve bekleyen değişiklikler gösteriliyor.'
          );
        } else {
          setError(err instanceof Error ? err.message : 'Veriler yüklenemedi.');
        }
      } finally {
        if (activeUserIdRef.current === uid) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [user?.id, isConfigured, persistAndReschedule, syncPendingQueue]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && activeUserIdRef.current && isConfigured) {
        void syncPendingQueue().then((processed) => {
          if (processed > 0) {
            void loadData(true);
          }
        });
      }
    });
    return () => sub.remove();
  }, [isConfigured, loadData, syncPendingQueue]);

  const refreshAll = useCallback(async () => {
    await loadData(true);
  }, [loadData]);

  const requireUser = useCallback(() => {
    assertSupabaseConfigured();
    if (!user || activeUserIdRef.current !== user.id) {
      throw new Error('Bu işlem için giriş yapmanız gerekiyor.');
    }
    return user;
  }, [user]);

  const stats = useMemo(
    () =>
      computeGarageStats(vehicles, records, new Date(), {
        fuelLogs,
        documents,
        thresholds: {
          daysThreshold: notificationSettings.daysThreshold,
          kmThreshold: notificationSettings.kmThreshold,
        },
      }),
    [vehicles, records, fuelLogs, documents, notificationSettings]
  );

  const updateNotificationSettings = useCallback(
    async (next: NotificationSettings) => {
      const currentUser = requireUser();
      setNotificationSettings(next);
      await saveNotificationSettings(currentUser.id, next);
      if (activeUserIdRef.current !== currentUser.id) return;
      await syncLocalDateNotifications(currentUser.id, stats.reminders, next);
      await checkForegroundKmReminders(currentUser.id, stats.reminders, next);
    },
    [requireUser, stats.reminders]
  );

  const queueOrThrow = useCallback(
    async (
      uid: string,
      err: unknown,
      item: Omit<
        OfflineQueueItem,
        'id' | 'userId' | 'createdAt' | 'attempts' | 'nextRetryAt'
      >
    ): Promise<boolean> => {
      if (isVersionConflictError(err) && item.entityId) {
        const snapshot = await fetchServerSnapshot(
          item.entity,
          item.entityId
        ).catch(() => null);
        if (activeUserIdRef.current !== uid) throw err;
        const nextConflicts = await recordConflict(uid, {
          id: `conflict_${item.clientRequestId}`,
          userId: uid,
          entity: item.entity,
          action: item.action,
          entityId: item.entityId,
          localPayload: item.payload ?? {},
          serverSnapshot: snapshot,
          createdAt: new Date().toISOString(),
          message:
            err instanceof Error
              ? err.message
              : 'Sunucuda daha güncel bir kayıt bulundu.',
        });
        if (activeUserIdRef.current === uid) {
          setConflicts(nextConflicts);
        }
        throw err;
      }

      if (!isLikelyNetworkError(err)) {
        throw err;
      }

      const nextQueue = await enqueueMutation(uid, {
        ...item,
        id: item.clientRequestId,
        userId: uid,
        createdAt: new Date().toISOString(),
        attempts: 0,
        nextRetryAt: Date.now(),
        lastError:
          err instanceof Error ? err.message : 'Çevrimdışı kuyruğa alındı',
      });
      if (activeUserIdRef.current === uid) {
        setPendingQueueCount(nextQueue.length);
        setIsOfflineMode(true);
      }
      return true;
    },
    [fetchServerSnapshot]
  );

  const resolveConflict = useCallback(
    async (conflictId: string, strategy: 'keepLocal' | 'keepServer') => {
      const currentUser = requireUser();
      const target = conflicts.find((c) => c.id === conflictId);
      if (!target) return;

      if (strategy === 'keepLocal') {
        if (target.action === 'delete') {
          if (target.entity === 'vehicle') {
            await deleteVehicle(supabase, currentUser.id, target.entityId);
          } else if (target.entity === 'maintenance') {
            await deleteMaintenanceRecord(
              supabase,
              currentUser.id,
              target.entityId
            );
          } else if (target.entity === 'document') {
            await deleteVehicleDocument(
              supabase,
              currentUser.id,
              target.entityId
            );
          } else if (target.entity === 'fuel') {
            await deleteFuelLog(supabase, currentUser.id, target.entityId);
          }
        } else {
          const payload = target.localPayload;
          if (target.entity === 'vehicle') {
            await updateVehicle(supabase, currentUser.id, target.entityId, {
              ...(payload as unknown as VehicleInput),
              expected_version: undefined,
            });
          } else if (target.entity === 'maintenance') {
            await updateMaintenanceRecord(
              supabase,
              currentUser.id,
              target.entityId,
              {
                ...(payload as unknown as MaintenanceInput),
                expected_version: undefined,
              }
            );
          } else if (target.entity === 'document') {
            await updateVehicleDocument(
              supabase,
              currentUser.id,
              target.entityId,
              {
                ...(payload as unknown as VehicleDocumentInput),
                expected_version: undefined,
              }
            );
          } else if (target.entity === 'fuel') {
            await updateFuelLog(supabase, currentUser.id, target.entityId, {
              ...(payload as unknown as FuelLogInput),
              expected_version: undefined,
            });
          }
        }
      }

      if (activeUserIdRef.current !== currentUser.id) return;
      const nextConflicts = await removeConflict(currentUser.id, conflictId);
      if (activeUserIdRef.current !== currentUser.id) return;
      setConflicts(nextConflicts);
      await loadData(true);
    },
    [conflicts, loadData, requireUser]
  );

  // --- Vehicles CRUD + Atomic Mileage ---
  const addVehicle = useCallback(
    async (input: VehicleInput): Promise<Vehicle> => {
      const currentUser = requireUser();
      const stableId = input.id ?? generateUuidV4();
      const reqId = input.client_request_id ?? generateClientRequestId('veh');
      try {
        const created = await createVehicle(supabase, currentUser.id, {
          ...input,
          id: stableId,
          client_request_id: reqId,
        });
        if (activeUserIdRef.current === currentUser.id) {
          const nextVehicles = [created, ...vehicles];
          setVehicles(nextVehicles);
          void persistAndReschedule(
            currentUser.id,
            { vehicles: nextVehicles, records, documents, fuelLogs, templates },
            notificationSettings
          );
        }
        return created;
      } catch (err) {
        await queueOrThrow(currentUser.id, err, {
          clientRequestId: reqId,
          entity: 'vehicle',
          action: 'create',
          entityId: stableId,
          payload: { ...input, id: stableId } as unknown as Record<string, unknown>,
        });
        const optimistic: Vehicle = {
          id: stableId,
          user_id: currentUser.id,
          vehicle_type: input.vehicle_type,
          make: input.make.trim(),
          model: input.model.trim(),
          year: input.year ?? null,
          plate: input.plate?.trim() ? input.plate.trim().toUpperCase() : null,
          mileage: input.mileage,
          notes: input.notes ?? null,
          version: 1,
          client_request_id: reqId,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        if (activeUserIdRef.current === currentUser.id) {
          const nextVehicles = [optimistic, ...vehicles];
          setVehicles(nextVehicles);
          void persistAndReschedule(
            currentUser.id,
            { vehicles: nextVehicles, records, documents, fuelLogs, templates },
            notificationSettings
          );
        }
        return optimistic;
      }
    },
    [
      documents,
      fuelLogs,
      notificationSettings,
      persistAndReschedule,
      queueOrThrow,
      records,
      requireUser,
      templates,
      vehicles,
    ]
  );

  const editVehicle = useCallback(
    async (vehicleId: string, input: VehicleInput): Promise<Vehicle> => {
      const currentUser = requireUser();
      const existing = vehicles.find((v) => v.id === vehicleId);
      const reqId = generateClientRequestId('veh_upd');
      try {
        const updated = await updateVehicle(supabase, currentUser.id, vehicleId, {
          ...input,
          expected_version: input.expected_version ?? existing?.version,
          last_mutation_id: reqId,
        });
        if (activeUserIdRef.current === currentUser.id) {
          const nextVehicles = vehicles.map((v) =>
            v.id === vehicleId ? updated : v
          );
          setVehicles(nextVehicles);
          void persistAndReschedule(
            currentUser.id,
            { vehicles: nextVehicles, records, documents, fuelLogs, templates },
            notificationSettings
          );
        }
        return updated;
      } catch (err) {
        await queueOrThrow(currentUser.id, err, {
          clientRequestId: reqId,
          entity: 'vehicle',
          action: 'update',
          entityId: vehicleId,
          expectedVersion: input.expected_version ?? existing?.version,
          payload: input as unknown as Record<string, unknown>,
        });
        const merged: Vehicle = {
          ...(existing ??
            ({
              id: vehicleId,
              user_id: currentUser.id,
              created_at: new Date().toISOString(),
            } as Vehicle)),
          ...input,
          year: input.year ?? null,
          plate: input.plate ?? null,
          notes: input.notes ?? null,
          updated_at: new Date().toISOString(),
        };
        if (activeUserIdRef.current === currentUser.id) {
          const nextVehicles = vehicles.map((v) =>
            v.id === vehicleId ? merged : v
          );
          setVehicles(nextVehicles);
          void persistAndReschedule(
            currentUser.id,
            { vehicles: nextVehicles, records, documents, fuelLogs, templates },
            notificationSettings
          );
        }
        return merged;
      }
    },
    [
      documents,
      fuelLogs,
      notificationSettings,
      persistAndReschedule,
      queueOrThrow,
      records,
      requireUser,
      templates,
      vehicles,
    ]
  );

  const quickAdvanceMileage = useCallback(
    async (vehicleId: string, candidateMileage: number): Promise<Vehicle> => {
      const currentUser = requireUser();
      const existing = vehicles.find((v) => v.id === vehicleId);
      const reqId = generateClientRequestId('veh_km');
      try {
        const updated = await advanceVehicleMileage(
          supabase,
          vehicleId,
          candidateMileage
        );
        if (activeUserIdRef.current === currentUser.id) {
          const nextVehicles = vehicles.map((v) =>
            v.id === vehicleId ? updated : v
          );
          setVehicles(nextVehicles);
          void persistAndReschedule(
            currentUser.id,
            { vehicles: nextVehicles, records, documents, fuelLogs, templates },
            notificationSettings
          );
        }
        return updated;
      } catch (err) {
        await queueOrThrow(currentUser.id, err, {
          clientRequestId: reqId,
          entity: 'vehicle',
          action: 'advance_mileage',
          entityId: vehicleId,
          dependsOnVehicleId: vehicleId,
          payload: { candidateMileage },
        });
        const optimistic: Vehicle = {
          ...(existing ??
            ({
              id: vehicleId,
              user_id: currentUser.id,
              vehicle_type: 'car',
              make: '',
              model: '',
              year: null,
              plate: null,
              mileage: 0,
              notes: null,
              created_at: new Date().toISOString(),
            } as Vehicle)),
          mileage: Math.max(existing?.mileage ?? 0, candidateMileage),
          updated_at: new Date().toISOString(),
        };
        if (activeUserIdRef.current === currentUser.id) {
          const nextVehicles = vehicles.map((v) =>
            v.id === vehicleId ? optimistic : v
          );
          setVehicles(nextVehicles);
          void persistAndReschedule(
            currentUser.id,
            { vehicles: nextVehicles, records, documents, fuelLogs, templates },
            notificationSettings
          );
        }
        return optimistic;
      }
    },
    [
      documents,
      fuelLogs,
      notificationSettings,
      persistAndReschedule,
      queueOrThrow,
      records,
      requireUser,
      templates,
      vehicles,
    ]
  );

  const correctMileage = useCallback(
    async (
      vehicleId: string,
      newMileage: number,
      reason: string,
      expectedVersion?: number
    ): Promise<Vehicle> => {
      const currentUser = requireUser();
      const updated = await correctVehicleMileage(
        supabase,
        vehicleId,
        newMileage,
        reason,
        expectedVersion
      );
      if (activeUserIdRef.current === currentUser.id) {
        const nextVehicles = vehicles.map((v) =>
          v.id === vehicleId ? updated : v
        );
        setVehicles(nextVehicles);
        void persistAndReschedule(
          currentUser.id,
          { vehicles: nextVehicles, records, documents, fuelLogs, templates },
          notificationSettings
        );
      }
      return updated;
    },
    [
      documents,
      fuelLogs,
      notificationSettings,
      persistAndReschedule,
      records,
      requireUser,
      templates,
      vehicles,
    ]
  );

  const removeVehicle = useCallback(
    async (vehicleId: string): Promise<void> => {
      const currentUser = requireUser();
      const existing = vehicles.find((v) => v.id === vehicleId);
      const reqId = generateClientRequestId('veh_del');
      try {
        await deleteVehicle(
          supabase,
          currentUser.id,
          vehicleId,
          existing?.version
        );
      } catch (err) {
        await queueOrThrow(currentUser.id, err, {
          clientRequestId: reqId,
          entity: 'vehicle',
          action: 'delete',
          entityId: vehicleId,
          expectedVersion: existing?.version,
        });
      }
      if (activeUserIdRef.current === currentUser.id) {
        const nextVehicles = vehicles.filter((v) => v.id !== vehicleId);
        const nextRecords = records.filter((r) => r.vehicle_id !== vehicleId);
        const nextDocs = documents.filter((d) => d.vehicle_id !== vehicleId);
        const nextFuel = fuelLogs.filter((f) => f.vehicle_id !== vehicleId);
        setVehicles(nextVehicles);
        setRecords(nextRecords);
        setDocuments(nextDocs);
        setFuelLogs(nextFuel);
        void persistAndReschedule(
          currentUser.id,
          {
            vehicles: nextVehicles,
            records: nextRecords,
            documents: nextDocs,
            fuelLogs: nextFuel,
            templates,
          },
          notificationSettings
        );
      }
    },
    [
      documents,
      fuelLogs,
      notificationSettings,
      persistAndReschedule,
      queueOrThrow,
      records,
      requireUser,
      templates,
      vehicles,
    ]
  );

  // --- Maintenance CRUD ---
  const addMaintenance = useCallback(
    async (input: MaintenanceInput): Promise<MaintenanceRecord> => {
      const currentUser = requireUser();
      const stableId = input.id ?? generateUuidV4();
      const reqId = input.client_request_id ?? generateClientRequestId('mnt');
      try {
        const created = await createMaintenanceRecord(supabase, currentUser.id, {
          ...input,
          id: stableId,
          client_request_id: reqId,
        });

        let nextVehicles = vehicles;
        if (
          input.mileage_at_service !== undefined &&
          input.mileage_at_service !== null
        ) {
          const freshVehicle = await getVehicleById(
            supabase,
            input.vehicle_id
          ).catch(() => null);
          if (freshVehicle) {
            nextVehicles = vehicles.map((v) =>
              v.id === freshVehicle.id ? freshVehicle : v
            );
          }
        }

        if (activeUserIdRef.current === currentUser.id) {
          const nextRecords = [created, ...records].sort((a, b) =>
            b.maintenance_date.localeCompare(a.maintenance_date)
          );
          setRecords(nextRecords);
          setVehicles(nextVehicles);
          void persistAndReschedule(
            currentUser.id,
            {
              vehicles: nextVehicles,
              records: nextRecords,
              documents,
              fuelLogs,
              templates,
            },
            notificationSettings
          );
        }
        return created;
      } catch (err) {
        await queueOrThrow(currentUser.id, err, {
          clientRequestId: reqId,
          entity: 'maintenance',
          action: 'create',
          entityId: stableId,
          dependsOnVehicleId: input.vehicle_id,
          payload: { ...input, id: stableId } as unknown as Record<string, unknown>,
        });
        const optimistic: MaintenanceRecord = {
          id: stableId,
          user_id: currentUser.id,
          vehicle_id: input.vehicle_id,
          maintenance_date: input.maintenance_date,
          maintenance_type: input.maintenance_type,
          service_category_id: input.service_category_id ?? null,
          cost_category: input.cost_category ?? 'maintenance',
          cost: input.cost,
          mileage_at_service: input.mileage_at_service ?? null,
          provider: input.provider ?? null,
          parts: input.parts ?? null,
          notes: input.notes ?? null,
          next_service_date: input.next_service_date ?? null,
          next_service_km: input.next_service_km ?? null,
          invoice_path: input.invoice_path ?? null,
          version: 1,
          client_request_id: reqId,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        if (activeUserIdRef.current === currentUser.id) {
          const nextRecords = [optimistic, ...records];
          const nextVehicles =
            input.mileage_at_service !== undefined &&
            input.mileage_at_service !== null
              ? vehicles.map((v) =>
                  v.id === input.vehicle_id
                    ? {
                        ...v,
                        mileage: Math.max(v.mileage, input.mileage_at_service!),
                      }
                    : v
                )
              : vehicles;
          setRecords(nextRecords);
          setVehicles(nextVehicles);
          void persistAndReschedule(
            currentUser.id,
            {
              vehicles: nextVehicles,
              records: nextRecords,
              documents,
              fuelLogs,
              templates,
            },
            notificationSettings
          );
        }
        return optimistic;
      }
    },
    [
      documents,
      fuelLogs,
      notificationSettings,
      persistAndReschedule,
      queueOrThrow,
      records,
      requireUser,
      templates,
      vehicles,
    ]
  );

  const editMaintenance = useCallback(
    async (
      recordId: string,
      input: MaintenanceInput
    ): Promise<MaintenanceRecord> => {
      const currentUser = requireUser();
      const existing = records.find((r) => r.id === recordId);
      const reqId = generateClientRequestId('mnt_upd');
      try {
        const updated = await updateMaintenanceRecord(
          supabase,
          currentUser.id,
          recordId,
          {
            ...input,
            expected_version: input.expected_version ?? existing?.version,
            last_mutation_id: reqId,
          }
        );
        if (activeUserIdRef.current === currentUser.id) {
          const nextRecords = records
            .map((r) => (r.id === recordId ? updated : r))
            .sort((a, b) => b.maintenance_date.localeCompare(a.maintenance_date));
          setRecords(nextRecords);
          void persistAndReschedule(
            currentUser.id,
            { vehicles, records: nextRecords, documents, fuelLogs, templates },
            notificationSettings
          );
        }
        return updated;
      } catch (err) {
        await queueOrThrow(currentUser.id, err, {
          clientRequestId: reqId,
          entity: 'maintenance',
          action: 'update',
          entityId: recordId,
          dependsOnVehicleId: input.vehicle_id,
          expectedVersion: input.expected_version ?? existing?.version,
          payload: input as unknown as Record<string, unknown>,
        });
        const merged: MaintenanceRecord = {
          ...(existing ??
            ({
              id: recordId,
              user_id: currentUser.id,
              created_at: new Date().toISOString(),
            } as MaintenanceRecord)),
          ...input,
          mileage_at_service: input.mileage_at_service ?? null,
          notes: input.notes ?? null,
          next_service_date: input.next_service_date ?? null,
          next_service_km: input.next_service_km ?? null,
          invoice_path: input.invoice_path ?? null,
          updated_at: new Date().toISOString(),
        };
        if (activeUserIdRef.current === currentUser.id) {
          const nextRecords = records.map((r) =>
            r.id === recordId ? merged : r
          );
          setRecords(nextRecords);
          void persistAndReschedule(
            currentUser.id,
            { vehicles, records: nextRecords, documents, fuelLogs, templates },
            notificationSettings
          );
        }
        return merged;
      }
    },
    [
      documents,
      fuelLogs,
      notificationSettings,
      persistAndReschedule,
      queueOrThrow,
      records,
      requireUser,
      templates,
      vehicles,
    ]
  );

  const removeMaintenance = useCallback(
    async (record: MaintenanceRecord): Promise<void> => {
      const currentUser = requireUser();
      const reqId = generateClientRequestId('mnt_del');
      try {
        await deleteMaintenanceRecord(
          supabase,
          currentUser.id,
          record.id,
          record.invoice_path,
          record.version
        );
      } catch (err) {
        await queueOrThrow(currentUser.id, err, {
          clientRequestId: reqId,
          entity: 'maintenance',
          action: 'delete',
          entityId: record.id,
          dependsOnVehicleId: record.vehicle_id,
          expectedVersion: record.version,
        });
      }
      if (activeUserIdRef.current === currentUser.id) {
        const nextRecords = records.filter((r) => r.id !== record.id);
        setRecords(nextRecords);
        void persistAndReschedule(
          currentUser.id,
          { vehicles, records: nextRecords, documents, fuelLogs, templates },
          notificationSettings
        );
      }
    },
    [
      documents,
      fuelLogs,
      notificationSettings,
      persistAndReschedule,
      queueOrThrow,
      records,
      requireUser,
      templates,
      vehicles,
    ]
  );

  // --- Documents CRUD ---
  const addDocument = useCallback(
    async (input: VehicleDocumentInput): Promise<VehicleDocument> => {
      const currentUser = requireUser();
      const stableId = input.id ?? generateUuidV4();
      const reqId = input.client_request_id ?? generateClientRequestId('doc');
      try {
        const created = await createVehicleDocument(supabase, currentUser.id, {
          ...input,
          id: stableId,
          client_request_id: reqId,
        });
        if (activeUserIdRef.current === currentUser.id) {
          const nextDocs = [created, ...documents];
          setDocuments(nextDocs);
          void persistAndReschedule(
            currentUser.id,
            { vehicles, records, documents: nextDocs, fuelLogs, templates },
            notificationSettings
          );
        }
        return created;
      } catch (err) {
        await queueOrThrow(currentUser.id, err, {
          clientRequestId: reqId,
          entity: 'document',
          action: 'create',
          entityId: stableId,
          dependsOnVehicleId: input.vehicle_id,
          payload: { ...input, id: stableId } as unknown as Record<string, unknown>,
        });
        const optimistic: VehicleDocument = {
          id: stableId,
          user_id: currentUser.id,
          vehicle_id: input.vehicle_id,
          doc_type: input.doc_type,
          title: input.title,
          provider: input.provider ?? null,
          policy_number: input.policy_number ?? null,
          start_date: input.start_date ?? null,
          expiry_date: input.expiry_date ?? null,
          cost: input.cost ?? 0,
          include_in_tco: input.include_in_tco ?? true,
          document_path: input.document_path ?? null,
          notes: input.notes ?? null,
          version: 1,
          client_request_id: reqId,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        if (activeUserIdRef.current === currentUser.id) {
          const nextDocs = [optimistic, ...documents];
          setDocuments(nextDocs);
          void persistAndReschedule(
            currentUser.id,
            { vehicles, records, documents: nextDocs, fuelLogs, templates },
            notificationSettings
          );
        }
        return optimistic;
      }
    },
    [
      documents,
      fuelLogs,
      notificationSettings,
      persistAndReschedule,
      queueOrThrow,
      records,
      requireUser,
      templates,
      vehicles,
    ]
  );

  const editDocument = useCallback(
    async (
      docId: string,
      input: VehicleDocumentInput
    ): Promise<VehicleDocument> => {
      const currentUser = requireUser();
      const existing = documents.find((d) => d.id === docId);
      const reqId = generateClientRequestId('doc_upd');
      try {
        const updated = await updateVehicleDocument(
          supabase,
          currentUser.id,
          docId,
          {
            ...input,
            expected_version: input.expected_version ?? existing?.version,
            last_mutation_id: reqId,
          }
        );
        if (activeUserIdRef.current === currentUser.id) {
          const nextDocs = documents.map((d) => (d.id === docId ? updated : d));
          setDocuments(nextDocs);
          void persistAndReschedule(
            currentUser.id,
            { vehicles, records, documents: nextDocs, fuelLogs, templates },
            notificationSettings
          );
        }
        return updated;
      } catch (err) {
        await queueOrThrow(currentUser.id, err, {
          clientRequestId: reqId,
          entity: 'document',
          action: 'update',
          entityId: docId,
          dependsOnVehicleId: input.vehicle_id,
          expectedVersion: input.expected_version ?? existing?.version,
          payload: input as unknown as Record<string, unknown>,
        });
        const merged: VehicleDocument = {
          ...(existing ??
            ({
              id: docId,
              user_id: currentUser.id,
              created_at: new Date().toISOString(),
            } as VehicleDocument)),
          ...input,
          provider: input.provider ?? null,
          policy_number: input.policy_number ?? null,
          start_date: input.start_date ?? null,
          expiry_date: input.expiry_date ?? null,
          include_in_tco: input.include_in_tco ?? true,
          document_path: input.document_path ?? null,
          notes: input.notes ?? null,
          updated_at: new Date().toISOString(),
        };
        if (activeUserIdRef.current === currentUser.id) {
          const nextDocs = documents.map((d) => (d.id === docId ? merged : d));
          setDocuments(nextDocs);
          void persistAndReschedule(
            currentUser.id,
            { vehicles, records, documents: nextDocs, fuelLogs, templates },
            notificationSettings
          );
        }
        return merged;
      }
    },
    [
      documents,
      fuelLogs,
      notificationSettings,
      persistAndReschedule,
      queueOrThrow,
      records,
      requireUser,
      templates,
      vehicles,
    ]
  );

  const removeDocument = useCallback(
    async (doc: VehicleDocument): Promise<void> => {
      const currentUser = requireUser();
      const reqId = generateClientRequestId('doc_del');
      try {
        await deleteVehicleDocument(
          supabase,
          currentUser.id,
          doc.id,
          doc.document_path,
          doc.version
        );
      } catch (err) {
        await queueOrThrow(currentUser.id, err, {
          clientRequestId: reqId,
          entity: 'document',
          action: 'delete',
          entityId: doc.id,
          dependsOnVehicleId: doc.vehicle_id,
          expectedVersion: doc.version,
        });
      }
      if (activeUserIdRef.current === currentUser.id) {
        const nextDocs = documents.filter((d) => d.id !== doc.id);
        setDocuments(nextDocs);
        void persistAndReschedule(
          currentUser.id,
          { vehicles, records, documents: nextDocs, fuelLogs, templates },
          notificationSettings
        );
      }
    },
    [
      documents,
      fuelLogs,
      notificationSettings,
      persistAndReschedule,
      queueOrThrow,
      records,
      requireUser,
      templates,
      vehicles,
    ]
  );

  // --- Fuel Logs CRUD ---
  const addFuelLog = useCallback(
    async (input: FuelLogInput): Promise<FuelLog> => {
      const currentUser = requireUser();
      const stableId = input.id ?? generateUuidV4();
      const reqId = input.client_request_id ?? generateClientRequestId('fuel');
      try {
        const created = await createFuelLog(supabase, currentUser.id, {
          ...input,
          id: stableId,
          client_request_id: reqId,
        });

        let nextVehicles = vehicles;
        const freshVehicle = await getVehicleById(
          supabase,
          input.vehicle_id
        ).catch(() => null);
        if (freshVehicle) {
          nextVehicles = vehicles.map((v) =>
            v.id === freshVehicle.id ? freshVehicle : v
          );
        }

        if (activeUserIdRef.current === currentUser.id) {
          const nextFuel = [created, ...fuelLogs];
          setFuelLogs(nextFuel);
          setVehicles(nextVehicles);
          void persistAndReschedule(
            currentUser.id,
            {
              vehicles: nextVehicles,
              records,
              documents,
              fuelLogs: nextFuel,
              templates,
            },
            notificationSettings
          );
        }
        return created;
      } catch (err) {
        await queueOrThrow(currentUser.id, err, {
          clientRequestId: reqId,
          entity: 'fuel',
          action: 'create',
          entityId: stableId,
          dependsOnVehicleId: input.vehicle_id,
          payload: { ...input, id: stableId } as unknown as Record<string, unknown>,
        });
        const optimistic: FuelLog = {
          id: stableId,
          user_id: currentUser.id,
          vehicle_id: input.vehicle_id,
          fill_date: input.fill_date,
          odometer_km: input.odometer_km,
          liters: input.liters,
          total_cost: input.total_cost,
          price_per_liter:
            input.liters > 0
              ? Number((input.total_cost / input.liters).toFixed(3))
              : null,
          is_full_tank: input.is_full_tank,
          station: input.station ?? null,
          notes: input.notes ?? null,
          version: 1,
          client_request_id: reqId,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        if (activeUserIdRef.current === currentUser.id) {
          const nextFuel = [optimistic, ...fuelLogs];
          const nextVehicles = vehicles.map((v) =>
            v.id === input.vehicle_id
              ? { ...v, mileage: Math.max(v.mileage, input.odometer_km) }
              : v
          );
          setFuelLogs(nextFuel);
          setVehicles(nextVehicles);
          void persistAndReschedule(
            currentUser.id,
            {
              vehicles: nextVehicles,
              records,
              documents,
              fuelLogs: nextFuel,
              templates,
            },
            notificationSettings
          );
        }
        return optimistic;
      }
    },
    [
      documents,
      fuelLogs,
      notificationSettings,
      persistAndReschedule,
      queueOrThrow,
      records,
      requireUser,
      templates,
      vehicles,
    ]
  );

  const editFuelLog = useCallback(
    async (logId: string, input: FuelLogInput): Promise<FuelLog> => {
      const currentUser = requireUser();
      const existing = fuelLogs.find((f) => f.id === logId);
      const reqId = generateClientRequestId('fuel_upd');
      try {
        const updated = await updateFuelLog(supabase, currentUser.id, logId, {
          ...input,
          expected_version: input.expected_version ?? existing?.version,
          last_mutation_id: reqId,
        });
        if (activeUserIdRef.current === currentUser.id) {
          const nextFuel = fuelLogs.map((f) => (f.id === logId ? updated : f));
          setFuelLogs(nextFuel);
          void persistAndReschedule(
            currentUser.id,
            { vehicles, records, documents, fuelLogs: nextFuel, templates },
            notificationSettings
          );
        }
        return updated;
      } catch (err) {
        await queueOrThrow(currentUser.id, err, {
          clientRequestId: reqId,
          entity: 'fuel',
          action: 'update',
          entityId: logId,
          dependsOnVehicleId: input.vehicle_id,
          expectedVersion: input.expected_version ?? existing?.version,
          payload: input as unknown as Record<string, unknown>,
        });
        const merged: FuelLog = {
          ...(existing ??
            ({
              id: logId,
              user_id: currentUser.id,
              created_at: new Date().toISOString(),
            } as FuelLog)),
          ...input,
          price_per_liter:
            input.liters > 0
              ? Number((input.total_cost / input.liters).toFixed(3))
              : null,
          station: input.station ?? null,
          notes: input.notes ?? null,
          updated_at: new Date().toISOString(),
        };
        if (activeUserIdRef.current === currentUser.id) {
          const nextFuel = fuelLogs.map((f) => (f.id === logId ? merged : f));
          setFuelLogs(nextFuel);
          void persistAndReschedule(
            currentUser.id,
            { vehicles, records, documents, fuelLogs: nextFuel, templates },
            notificationSettings
          );
        }
        return merged;
      }
    },
    [
      documents,
      fuelLogs,
      notificationSettings,
      persistAndReschedule,
      queueOrThrow,
      records,
      requireUser,
      templates,
      vehicles,
    ]
  );

  const removeFuelLog = useCallback(
    async (log: FuelLog): Promise<void> => {
      const currentUser = requireUser();
      const reqId = generateClientRequestId('fuel_del');
      try {
        await deleteFuelLog(supabase, currentUser.id, log.id, log.version);
      } catch (err) {
        await queueOrThrow(currentUser.id, err, {
          clientRequestId: reqId,
          entity: 'fuel',
          action: 'delete',
          entityId: log.id,
          dependsOnVehicleId: log.vehicle_id,
          expectedVersion: log.version,
        });
      }
      if (activeUserIdRef.current === currentUser.id) {
        const nextFuel = fuelLogs.filter((f) => f.id !== log.id);
        setFuelLogs(nextFuel);
        void persistAndReschedule(
          currentUser.id,
          { vehicles, records, documents, fuelLogs: nextFuel, templates },
          notificationSettings
        );
      }
    },
    [
      documents,
      fuelLogs,
      notificationSettings,
      persistAndReschedule,
      queueOrThrow,
      records,
      requireUser,
      templates,
      vehicles,
    ]
  );

  // --- Service Templates CRUD ---
  const addTemplate = useCallback(
    async (input: ServiceTemplateInput): Promise<ServiceTemplate> => {
      const currentUser = requireUser();
      const stableId = input.id ?? generateUuidV4();
      const reqId = input.client_request_id ?? generateClientRequestId('tpl');
      try {
        const created = await createServiceTemplate(supabase, currentUser.id, {
          ...input,
          id: stableId,
          client_request_id: reqId,
        });
        if (activeUserIdRef.current === currentUser.id) {
          setTemplates((prev) => [...prev, created]);
        }
        return created;
      } catch (err) {
        await queueOrThrow(currentUser.id, err, {
          clientRequestId: reqId,
          entity: 'template',
          action: 'create',
          entityId: stableId,
          payload: { ...input, id: stableId } as unknown as Record<string, unknown>,
        });
        const optimistic: ServiceTemplate = {
          id: stableId,
          user_id: currentUser.id,
          vehicle_type: input.vehicle_type,
          service_category_id: input.service_category_id,
          name: input.name,
          interval_km: input.interval_km ?? null,
          interval_days: input.interval_days ?? null,
          default_notes: input.default_notes ?? null,
          version: 1,
          client_request_id: reqId,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        if (activeUserIdRef.current === currentUser.id) {
          setTemplates((prev) => [...prev, optimistic]);
        }
        return optimistic;
      }
    },
    [queueOrThrow, requireUser]
  );

  const editTemplate = useCallback(
    async (
      templateId: string,
      input: ServiceTemplateInput
    ): Promise<ServiceTemplate> => {
      const currentUser = requireUser();
      const existing = templates.find((t) => t.id === templateId);
      const updated = await updateServiceTemplate(
        supabase,
        currentUser.id,
        templateId,
        {
          ...input,
          expected_version: input.expected_version ?? existing?.version,
        }
      );
      if (activeUserIdRef.current === currentUser.id) {
        setTemplates((prev) =>
          prev.map((t) => (t.id === templateId ? updated : t))
        );
      }
      return updated;
    },
    [requireUser, templates]
  );

  const removeTemplate = useCallback(
    async (templateId: string): Promise<void> => {
      const currentUser = requireUser();
      try {
        await deleteServiceTemplate(supabase, currentUser.id, templateId);
      } catch (err) {
        await queueOrThrow(currentUser.id, err, {
          clientRequestId: generateClientRequestId('tpl_del'),
          entity: 'template',
          action: 'delete',
          entityId: templateId,
        });
      }
      if (activeUserIdRef.current === currentUser.id) {
        setTemplates((prev) => prev.filter((t) => t.id !== templateId));
      }
    },
    [queueOrThrow, requireUser]
  );

  const value = useMemo<GarageContextValue>(
    () => ({
      vehicles,
      records,
      documents,
      fuelLogs,
      templates,
      stats,
      notificationSettings,
      pendingQueueCount,
      conflicts,
      isOfflineMode,
      loading,
      refreshing,
      error,
      refreshAll,
      syncPendingQueue,
      resolveConflict,
      updateNotificationSettings,
      addVehicle,
      editVehicle,
      quickAdvanceMileage,
      correctMileage,
      removeVehicle,
      addMaintenance,
      editMaintenance,
      removeMaintenance,
      addDocument,
      editDocument,
      removeDocument,
      addFuelLog,
      editFuelLog,
      removeFuelLog,
      addTemplate,
      editTemplate,
      removeTemplate,
    }),
    [
      vehicles,
      records,
      documents,
      fuelLogs,
      templates,
      stats,
      notificationSettings,
      pendingQueueCount,
      conflicts,
      isOfflineMode,
      loading,
      refreshing,
      error,
      refreshAll,
      syncPendingQueue,
      resolveConflict,
      updateNotificationSettings,
      addVehicle,
      editVehicle,
      quickAdvanceMileage,
      correctMileage,
      removeVehicle,
      addMaintenance,
      editMaintenance,
      removeMaintenance,
      addDocument,
      editDocument,
      removeDocument,
      addFuelLog,
      editFuelLog,
      removeFuelLog,
      addTemplate,
      editTemplate,
      removeTemplate,
    ]
  );

  return (
    <GarageContext.Provider value={value}>{children}</GarageContext.Provider>
  );
}

export function useGarage(): GarageContextValue {
  const ctx = useContext(GarageContext);
  if (!ctx) {
    throw new Error('useGarage must be used within a GarageProvider');
  }
  return ctx;
}
