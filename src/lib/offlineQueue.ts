import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  FuelLog,
  FuelLogInput,
  MaintenanceInput,
  MaintenanceRecord,
  OfflineQueueItem,
  ServiceTemplate,
  ServiceTemplateInput,
  SyncConflict,
  Vehicle,
  VehicleDocument,
  VehicleDocumentInput,
  VehicleInput,
} from '../types/models';

export interface UserGarageCache {
  vehicles: Vehicle[];
  records: MaintenanceRecord[];
  documents: VehicleDocument[];
  fuelLogs: FuelLog[];
  templates: ServiceTemplate[];
  updatedAt: string;
}

const cacheKey = (userId: string) => `gearlog_cache_v1_${userId}`;
const queueKey = (userId: string) => `gearlog_queue_v1_${userId}`;
const conflictKey = (userId: string) => `gearlog_conflicts_v1_${userId}`;

// Per-user serialization locks & single-flight flush map
const userLocks = new Map<string, Promise<unknown>>();
const activeFlushes = new Map<string, Promise<FlushQueueSummary>>();

function withUserQueueLock<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const prev = userLocks.get(userId) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  const cleanup = () => {
    if (userLocks.get(userId) === next) {
      userLocks.delete(userId);
    }
  };
  userLocks.set(userId, next);
  next.then(cleanup, cleanup);
  return next;
}

/**
 * Generates an RFC 4122 v4 UUID accepted directly by Postgres `uuid` primary keys.
 * Eliminates fake `offline_` IDs so dependent offline records reference real IDs immediately.
 */
export function generateUuidV4(): string {
  const g = globalThis as unknown as {
    crypto?: {
      randomUUID?: () => string;
      getRandomValues?: (arr: Uint8Array) => Uint8Array;
    };
  };
  if (g.crypto && typeof g.crypto.randomUUID === 'function') {
    return g.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (g.crypto && typeof g.crypto.getRandomValues === 'function') {
    g.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function generateClientRequestId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function computeBackoffMs(attempts: number): number {
  const safe = Math.max(1, attempts);
  return Math.min(60_000, 2000 * Math.pow(2, safe - 1));
}

export function isLikelyNetworkError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  return (
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('fetch failed') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('offline') ||
    msg.includes('econnrefused') ||
    msg.includes('enotfound') ||
    msg.includes('socket') ||
    msg.includes('aborted')
  );
}

export function isVersionConflictError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toUpperCase();
  return msg.includes('VERSION_CONFLICT');
}

async function readQueueUnsafe(userId: string): Promise<OfflineQueueItem[]> {
  const raw = await AsyncStorage.getItem(queueKey(userId));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as OfflineQueueItem[];
    return Array.isArray(parsed)
      ? parsed.filter((item) => item.userId === userId)
      : [];
  } catch {
    return [];
  }
}

async function writeQueueUnsafe(
  userId: string,
  items: OfflineQueueItem[]
): Promise<void> {
  const isolated = items.filter((item) => item.userId === userId);
  await AsyncStorage.setItem(queueKey(userId), JSON.stringify(isolated));
}

export async function saveUserCache(
  userId: string,
  cache: UserGarageCache
): Promise<void> {
  await AsyncStorage.setItem(cacheKey(userId), JSON.stringify(cache));
}

export async function loadUserCache(
  userId: string
): Promise<UserGarageCache | null> {
  const raw = await AsyncStorage.getItem(cacheKey(userId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as UserGarageCache;
  } catch {
    return null;
  }
}

export function loadQueue(userId: string): Promise<OfflineQueueItem[]> {
  return withUserQueueLock(userId, () => readQueueUnsafe(userId));
}

export function enqueueMutation(
  userId: string,
  item: OfflineQueueItem
): Promise<OfflineQueueItem[]> {
  if (item.userId !== userId) {
    return Promise.reject(new Error('Kuyruk öğesi aktif kullanıcı ile eşleşmiyor.'));
  }
  return withUserQueueLock(userId, async () => {
    const current = await readQueueUnsafe(userId);
    const exists = current.some(
      (q) => q.clientRequestId === item.clientRequestId || q.id === item.id
    );
    const next = exists ? current : [...current, item];
    await writeQueueUnsafe(userId, next);
    return next;
  });
}

export async function loadConflicts(userId: string): Promise<SyncConflict[]> {
  const raw = await AsyncStorage.getItem(conflictKey(userId));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as SyncConflict[];
    return Array.isArray(parsed)
      ? parsed.filter((c) => c.userId === userId)
      : [];
  } catch {
    return [];
  }
}

export async function recordConflict(
  userId: string,
  conflict: SyncConflict
): Promise<SyncConflict[]> {
  return withUserQueueLock(userId, async () => {
    const current = await loadConflicts(userId);
    const filtered = current.filter(
      (c) => !(c.entity === conflict.entity && c.entityId === conflict.entityId)
    );
    const next = [conflict, ...filtered];
    await AsyncStorage.setItem(conflictKey(userId), JSON.stringify(next));
    return next;
  });
}

export async function removeConflict(
  userId: string,
  conflictId: string
): Promise<SyncConflict[]> {
  return withUserQueueLock(userId, async () => {
    const current = await loadConflicts(userId);
    const next = current.filter((c) => c.id !== conflictId);
    await AsyncStorage.setItem(conflictKey(userId), JSON.stringify(next));
    return next;
  });
}

/**
 * Pure deterministic overlay: replays all pending queue mutations on top of a
 * server or cached snapshot so fresh server fetches NEVER overwrite unsynced local changes.
 */
export function applyPendingQueueOverlay(
  base: Omit<UserGarageCache, 'updatedAt'>,
  queue: OfflineQueueItem[]
): Omit<UserGarageCache, 'updatedAt'> {
  let vehicles = [...base.vehicles];
  let records = [...base.records];
  let documents = [...base.documents];
  let fuelLogs = [...base.fuelLogs];
  let templates = [...base.templates];

  for (const item of queue) {
    const nowIso = item.createdAt;
    if (item.entity === 'vehicle') {
      if (item.action === 'create' && item.entityId && item.payload) {
        const input = item.payload as unknown as VehicleInput;
        if (!vehicles.some((v) => v.id === item.entityId)) {
          vehicles = [
            {
              id: item.entityId,
              user_id: item.userId,
              vehicle_type: input.vehicle_type,
              make: input.make.trim(),
              model: input.model.trim(),
              year: input.year ?? null,
              plate: input.plate?.trim() ? input.plate.trim().toUpperCase() : null,
              mileage: input.mileage,
              notes: input.notes ?? null,
              version: 1,
              client_request_id: item.clientRequestId,
              created_at: nowIso,
              updated_at: nowIso,
            },
            ...vehicles,
          ];
        }
      } else if (item.action === 'update' && item.entityId && item.payload) {
        const input = item.payload as unknown as VehicleInput;
        vehicles = vehicles.map((v) =>
          v.id === item.entityId
            ? {
                ...v,
                vehicle_type: input.vehicle_type,
                make: input.make.trim(),
                model: input.model.trim(),
                year: input.year ?? null,
                plate: input.plate?.trim() ? input.plate.trim().toUpperCase() : null,
                mileage: input.mileage,
                notes: input.notes ?? null,
                updated_at: nowIso,
              }
            : v
        );
      } else if (item.action === 'advance_mileage' && item.entityId && item.payload) {
        const candidate = Number(item.payload.candidateMileage) || 0;
        vehicles = vehicles.map((v) =>
          v.id === item.entityId
            ? { ...v, mileage: Math.max(v.mileage, candidate), updated_at: nowIso }
            : v
        );
      } else if (item.action === 'delete' && item.entityId) {
        vehicles = vehicles.filter((v) => v.id !== item.entityId);
        records = records.filter((r) => r.vehicle_id !== item.entityId);
        documents = documents.filter((d) => d.vehicle_id !== item.entityId);
        fuelLogs = fuelLogs.filter((f) => f.vehicle_id !== item.entityId);
      }
    } else if (item.entity === 'maintenance') {
      if (item.action === 'create' && item.entityId && item.payload) {
        const input = item.payload as unknown as MaintenanceInput;
        if (!records.some((r) => r.id === item.entityId)) {
          records = [
            {
              id: item.entityId,
              user_id: item.userId,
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
              invoice_path:
                input.invoice_path ?? item.attachment?.deterministicPath ?? null,
              version: 1,
              client_request_id: item.clientRequestId,
              created_at: nowIso,
              updated_at: nowIso,
            },
            ...records,
          ];
          if (input.mileage_at_service !== undefined && input.mileage_at_service !== null) {
            const km = input.mileage_at_service;
            vehicles = vehicles.map((v) =>
              v.id === input.vehicle_id ? { ...v, mileage: Math.max(v.mileage, km) } : v
            );
          }
        }
      } else if (item.action === 'update' && item.entityId && item.payload) {
        const input = item.payload as unknown as MaintenanceInput;
        records = records.map((r) =>
          r.id === item.entityId
            ? {
                ...r,
                ...input,
                mileage_at_service: input.mileage_at_service ?? null,
                notes: input.notes ?? null,
                next_service_date: input.next_service_date ?? null,
                next_service_km: input.next_service_km ?? null,
                invoice_path:
                  input.invoice_path ??
                  item.attachment?.deterministicPath ??
                  r.invoice_path,
                updated_at: nowIso,
              }
            : r
        );
      } else if (item.action === 'delete' && item.entityId) {
        records = records.filter((r) => r.id !== item.entityId);
      }
    } else if (item.entity === 'document') {
      if (item.action === 'create' && item.entityId && item.payload) {
        const input = item.payload as unknown as VehicleDocumentInput;
        if (!documents.some((d) => d.id === item.entityId)) {
          documents = [
            {
              id: item.entityId,
              user_id: item.userId,
              vehicle_id: input.vehicle_id,
              doc_type: input.doc_type,
              title: input.title,
              provider: input.provider ?? null,
              policy_number: input.policy_number ?? null,
              start_date: input.start_date ?? null,
              expiry_date: input.expiry_date ?? null,
              cost: input.cost ?? 0,
              include_in_tco: input.include_in_tco ?? true,
              document_path:
                input.document_path ?? item.attachment?.deterministicPath ?? null,
              notes: input.notes ?? null,
              version: 1,
              client_request_id: item.clientRequestId,
              created_at: nowIso,
              updated_at: nowIso,
            },
            ...documents,
          ];
        }
      } else if (item.action === 'update' && item.entityId && item.payload) {
        const input = item.payload as unknown as VehicleDocumentInput;
        documents = documents.map((d) =>
          d.id === item.entityId
            ? {
                ...d,
                ...input,
                provider: input.provider ?? null,
                policy_number: input.policy_number ?? null,
                start_date: input.start_date ?? null,
                expiry_date: input.expiry_date ?? null,
                include_in_tco: input.include_in_tco ?? true,
                document_path:
                  input.document_path ??
                  item.attachment?.deterministicPath ??
                  d.document_path,
                notes: input.notes ?? null,
                updated_at: nowIso,
              }
            : d
        );
      } else if (item.action === 'delete' && item.entityId) {
        documents = documents.filter((d) => d.id !== item.entityId);
      }
    } else if (item.entity === 'fuel') {
      if (item.action === 'create' && item.entityId && item.payload) {
        const input = item.payload as unknown as FuelLogInput;
        if (!fuelLogs.some((f) => f.id === item.entityId)) {
          fuelLogs = [
            {
              id: item.entityId,
              user_id: item.userId,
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
              client_request_id: item.clientRequestId,
              created_at: nowIso,
              updated_at: nowIso,
            },
            ...fuelLogs,
          ];
          vehicles = vehicles.map((v) =>
            v.id === input.vehicle_id
              ? { ...v, mileage: Math.max(v.mileage, input.odometer_km) }
              : v
          );
        }
      } else if (item.action === 'update' && item.entityId && item.payload) {
        const input = item.payload as unknown as FuelLogInput;
        fuelLogs = fuelLogs.map((f) =>
          f.id === item.entityId
            ? {
                ...f,
                ...input,
                station: input.station ?? null,
                notes: input.notes ?? null,
                updated_at: nowIso,
              }
            : f
        );
      } else if (item.action === 'delete' && item.entityId) {
        fuelLogs = fuelLogs.filter((f) => f.id !== item.entityId);
      }
    } else if (item.entity === 'template') {
      if (item.action === 'create' && item.entityId && item.payload) {
        const input = item.payload as unknown as ServiceTemplateInput;
        if (!templates.some((t) => t.id === item.entityId)) {
          templates = [
            ...templates,
            {
              id: item.entityId,
              user_id: item.userId,
              vehicle_type: input.vehicle_type,
              service_category_id: input.service_category_id,
              name: input.name,
              interval_km: input.interval_km ?? null,
              interval_days: input.interval_days ?? null,
              default_notes: input.default_notes ?? null,
              version: 1,
              client_request_id: item.clientRequestId,
              created_at: nowIso,
              updated_at: nowIso,
            },
          ];
        }
      } else if (item.action === 'delete' && item.entityId) {
        templates = templates.filter((t) => t.id !== item.entityId);
      }
    }
  }

  return { vehicles, records, documents, fuelLogs, templates };
}

export interface FlushQueueCallbacks {
  getCurrentUserId: () => string | null;
  executeItem: (item: OfflineQueueItem) => Promise<void>;
  fetchServerSnapshot?: (
    entity: OfflineQueueItem['entity'],
    entityId: string
  ) => Promise<Record<string, unknown> | null>;
}

export interface FlushQueueSummary {
  processed: number;
  remaining: number;
  conflictsAdded: number;
  abortedDueToAuthChange: boolean;
}

/**
 * Single-flight, atomic, dependency-ordered per-user queue flusher:
 * - Only one flush runs per user at a time; concurrent callers await the same promise.
 * - Updates/removes ONLY the processed item ID under the per-user lock, so items
 *   enqueued concurrently while a network call is in flight are NEVER dropped.
 * - Preserves dependency order: if an item for an entity or vehicle fails transiently,
 *   later items depending on that same entity/vehicle wait behind it.
 * - Enforces stale auth guard before and after every await.
 */
export function flushOfflineQueue(
  userId: string,
  callbacks: FlushQueueCallbacks,
  nowMs: number = Date.now()
): Promise<FlushQueueSummary> {
  const existing = activeFlushes.get(userId);
  if (existing) {
    return existing;
  }

  const run = (async (): Promise<FlushQueueSummary> => {
    if (callbacks.getCurrentUserId() !== userId) {
      return {
        processed: 0,
        remaining: 0,
        conflictsAdded: 0,
        abortedDueToAuthChange: true,
      };
    }

    let processed = 0;
    let conflictsAdded = 0;
    const blockedEntities = new Set<string>();
    const blockedVehicles = new Set<string>();
    const attemptedThisRun = new Set<string>();

    while (true) {
      if (callbacks.getCurrentUserId() !== userId) {
        const live = await loadQueue(userId);
        return {
          processed,
          remaining: live.length,
          conflictsAdded,
          abortedDueToAuthChange: true,
        };
      }

      // Pick the next ready, unblocked item from the LIVE queue under lock
      const nextItem = await withUserQueueLock(userId, async () => {
        const live = await readQueueUnsafe(userId);
        for (const candidate of live) {
          if (attemptedThisRun.has(candidate.id)) continue;

          const entityKey = candidate.entityId
            ? `${candidate.entity}:${candidate.entityId}`
            : null;
          const vehDep =
            candidate.dependsOnVehicleId ??
            (candidate.entity === 'vehicle' ? candidate.entityId : undefined);

          if (
            (entityKey && blockedEntities.has(entityKey)) ||
            (vehDep && blockedVehicles.has(vehDep))
          ) {
            continue;
          }

          if (candidate.nextRetryAt > nowMs) {
            if (entityKey) blockedEntities.add(entityKey);
            if (candidate.entity === 'vehicle' && candidate.entityId) {
              blockedVehicles.add(candidate.entityId);
            }
            continue;
          }

          return candidate;
        }
        return null;
      });

      if (!nextItem) {
        break;
      }

      attemptedThisRun.add(nextItem.id);

      try {
        await callbacks.executeItem(nextItem);

        // Even if auth switched during the network call, the server write succeeded,
        // so remove that specific item from `userId`'s queue and abort further work.
        await withUserQueueLock(userId, async () => {
          const live = await readQueueUnsafe(userId);
          await writeQueueUnsafe(
            userId,
            live.filter((q) => q.id !== nextItem.id)
          );
        });
        processed += 1;

        if (callbacks.getCurrentUserId() !== userId) {
          const live = await loadQueue(userId);
          return {
            processed,
            remaining: live.length,
            conflictsAdded,
            abortedDueToAuthChange: true,
          };
        }
      } catch (err) {
        if (isVersionConflictError(err) && nextItem.entityId) {
          const serverSnapshot = callbacks.fetchServerSnapshot
            ? await callbacks
                .fetchServerSnapshot(nextItem.entity, nextItem.entityId)
                .catch(() => null)
            : null;

          await recordConflict(userId, {
            id: `conflict_${nextItem.id}`,
            userId,
            entity: nextItem.entity,
            action: nextItem.action,
            entityId: nextItem.entityId,
            localPayload: nextItem.payload ?? {},
            serverSnapshot,
            createdAt: new Date(nowMs).toISOString(),
            message:
              err instanceof Error
                ? err.message
                : 'Sunucuda daha güncel bir sürüm bulundu.',
          });

          await withUserQueueLock(userId, async () => {
            const live = await readQueueUnsafe(userId);
            await writeQueueUnsafe(
              userId,
              live.filter((q) => q.id !== nextItem.id)
            );
          });
          conflictsAdded += 1;
        } else {
          // Block any later dependent mutations for this entity/vehicle to preserve ordering
          if (nextItem.entityId) {
            blockedEntities.add(`${nextItem.entity}:${nextItem.entityId}`);
            if (nextItem.entity === 'vehicle') {
              blockedVehicles.add(nextItem.entityId);
            }
          }
          const nextAttempts = nextItem.attempts + 1;
          await withUserQueueLock(userId, async () => {
            const live = await readQueueUnsafe(userId);
            const updated = live.map((q) =>
              q.id === nextItem.id
                ? {
                    ...q,
                    attempts: nextAttempts,
                    nextRetryAt: nowMs + computeBackoffMs(nextAttempts),
                    lastError:
                      err instanceof Error
                        ? err.message
                        : 'Senkronizasyon hatası',
                  }
                : q
            );
            await writeQueueUnsafe(userId, updated);
          });
        }
      }
    }

    const finalQueue = await loadQueue(userId);
    return {
      processed,
      remaining: finalQueue.length,
      conflictsAdded,
      abortedDueToAuthChange: false,
    };
  })();

  activeFlushes.set(userId, run);
  const clearFlush = () => {
    if (activeFlushes.get(userId) === run) {
      activeFlushes.delete(userId);
    }
  };
  run.then(clearFlush, clearFlush);
  return run;
}
