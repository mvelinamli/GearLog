const mockAsyncMap = new Map<string, string>();
const mockKeychainMap = new Map<string, string>();
let mockFailNextKeychainKey: string | null = null;

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (k: string) => mockAsyncMap.get(k) ?? null),
  setItem: jest.fn(async (k: string, v: string) => {
    mockAsyncMap.set(k, v);
  }),
  removeItem: jest.fn(async (k: string) => {
    mockAsyncMap.delete(k);
  }),
}));

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (k: string) => mockKeychainMap.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => {
    if (mockFailNextKeychainKey && k.includes(mockFailNextKeychainKey)) {
      throw new Error('Keychain write failed');
    }
    mockKeychainMap.set(k, v);
  }),
  deleteItemAsync: jest.fn(async (k: string) => {
    mockKeychainMap.delete(k);
  }),
}));

jest.mock('expo-image-manipulator', () => ({
  manipulateAsync: jest.fn(),
  SaveFormat: { JPEG: 'jpeg' },
}));
jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
}));

import { SupabaseClient } from '@supabase/supabase-js';
import {
  applyPendingQueueOverlay,
  enqueueMutation,
  flushOfflineQueue,
  generateUuidV4,
  loadQueue,
} from '../lib/offlineQueue';
import { secureSessionStorage } from '../lib/secureStorage';
import { executeWithSafeAttachmentCommit } from '../services/imageService';
import { recognizeOdometerLocally } from '../services/ocrService';
import { assertUserOwnedStoragePath } from '../services/storageService';
import { deleteVehicle, updateVehicle } from '../services/vehiclesService';

describe('GearLog v1.1 Hardening Suite', () => {
  beforeEach(() => {
    mockAsyncMap.clear();
    mockKeychainMap.clear();
    mockFailNextKeychainKey = null;
  });

  test('queue race & single-flight: concurrent enqueue during flush is never dropped and flush never duplicates', async () => {
    await enqueueMutation('u1', {
      id: 'item-1',
      clientRequestId: 'req-1',
      userId: 'u1',
      entity: 'fuel',
      action: 'create',
      entityId: generateUuidV4(),
      createdAt: '2026-12-25T10:00:00Z',
      attempts: 0,
      nextRetryAt: 0,
    });

    const executed: string[] = [];
    const callbacks = {
      getCurrentUserId: () => 'u1',
      executeItem: async (item: { id: string }) => {
        executed.push(item.id);
        if (item.id === 'item-1') {
          // Append item-2 concurrently while item-1 is in flight!
          await enqueueMutation('u1', {
            id: 'item-2',
            clientRequestId: 'req-2',
            userId: 'u1',
            entity: 'fuel',
            action: 'create',
            entityId: generateUuidV4(),
            createdAt: '2026-12-25T10:00:01Z',
            attempts: 0,
            nextRetryAt: 0,
          });
        }
      },
    };

    const [s1, s2] = await Promise.all([
      flushOfflineQueue('u1', callbacks, Date.now()),
      flushOfflineQueue('u1', callbacks, Date.now()),
    ]);

    expect(s1).toEqual(s2);
    expect(executed).toEqual(['item-1', 'item-2']);
    expect(await loadQueue('u1')).toHaveLength(0);
  });

  test('offline restart + dependent records with stable UUIDs + pending overlay + dependency ordering', async () => {
    const vehicleUuid = generateUuidV4();
    const maintUuid = generateUuidV4();
    expect(vehicleUuid).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    );

    await enqueueMutation('u1', {
      id: 'q-veh',
      clientRequestId: 'req-veh',
      userId: 'u1',
      entity: 'vehicle',
      action: 'create',
      entityId: vehicleUuid,
      payload: {
        id: vehicleUuid,
        vehicle_type: 'motorcycle',
        make: 'Honda',
        model: 'CB650R',
        mileage: 12000,
      },
      createdAt: '2026-12-25T10:00:00Z',
      attempts: 0,
      nextRetryAt: 0,
    });

    await enqueueMutation('u1', {
      id: 'q-mnt',
      clientRequestId: 'req-mnt',
      userId: 'u1',
      entity: 'maintenance',
      action: 'create',
      entityId: maintUuid,
      dependsOnVehicleId: vehicleUuid,
      payload: {
        id: maintUuid,
        vehicle_id: vehicleUuid,
        maintenance_date: '2026-12-25',
        maintenance_type: 'Yağ ve Filtre Değişimi',
        cost: 3000,
        mileage_at_service: 12400,
      },
      createdAt: '2026-12-25T10:01:00Z',
      attempts: 0,
      nextRetryAt: 0,
    });

    // Pending overlay survives empty server snapshot on restart
    const queue = await loadQueue('u1');
    const overlaid = applyPendingQueueOverlay(
      { vehicles: [], records: [], documents: [], fuelLogs: [], templates: [] },
      queue
    );
    expect(overlaid.vehicles).toHaveLength(1);
    expect(overlaid.vehicles[0].id).toBe(vehicleUuid);
    expect(overlaid.vehicles[0].mileage).toBe(12400);
    expect(overlaid.records).toHaveLength(1);
    expect(overlaid.records[0].vehicle_id).toBe(vehicleUuid);

    // If vehicle create fails transiently, dependent maintenance MUST NOT run out-of-order
    const attempted: string[] = [];
    const summary = await flushOfflineQueue(
      'u1',
      {
        getCurrentUserId: () => 'u1',
        executeItem: async (item) => {
          attempted.push(item.id);
          if (item.id === 'q-veh') throw new Error('Network timeout');
        },
      },
      1_000_000
    );

    expect(attempted).toEqual(['q-veh']);
    expect(summary.remaining).toBe(2);
  });

  test('idempotent response-lost update succeeds via last_mutation_id without false conflict', async () => {
    const alreadyCommittedRow = {
      id: 'veh-1',
      user_id: 'u1',
      vehicle_type: 'car',
      make: 'Toyota',
      model: 'Corolla',
      year: 2022,
      plate: null,
      mileage: 50000,
      notes: null,
      version: 2,
      last_mutation_id: 'mut-42',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-12-25T10:00:00Z',
    };

    const mockClient = {
      from: jest.fn().mockReturnValue({
        update: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                select: jest.fn().mockReturnValue({
                  maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
                }),
              }),
            }),
          }),
        }),
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest
              .fn()
              .mockResolvedValue({ data: alreadyCommittedRow, error: null }),
          }),
        }),
      }),
    } as unknown as SupabaseClient;

    const result = await updateVehicle(mockClient, 'u1', 'veh-1', {
      vehicle_type: 'car',
      make: 'Toyota',
      model: 'Corolla',
      mileage: 50000,
      expected_version: 1,
      last_mutation_id: 'mut-42',
    });

    expect(result.version).toBe(2);
    expect(result.last_mutation_id).toBe('mut-42');
  });

  test('version-aware delete detects stale version conflict and treats missing row idempotently', async () => {
    const makeDeleteClient = (serverRowAfterMiss: unknown) =>
      ({
        from: jest.fn().mockReturnValue({
          delete: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  select: jest.fn().mockResolvedValue({ data: [], error: null }),
                }),
              }),
            }),
          }),
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest
                .fn()
                .mockResolvedValue({ data: serverRowAfterMiss, error: null }),
            }),
          }),
        }),
      }) as unknown as SupabaseClient;

    // Row still exists with newer version -> VERSION_CONFLICT
    await expect(
      deleteVehicle(makeDeleteClient({ id: 'veh-1', version: 2 }), 'u1', 'veh-1', 1)
    ).rejects.toThrow('VERSION_CONFLICT');

    // Row already deleted -> idempotent success
    await expect(
      deleteVehicle(makeDeleteClient(null), 'u1', 'veh-1', 1)
    ).resolves.toBeUndefined();
  });

  test('ambiguous network failure NEVER deletes uploaded attachment; referenced old path is NEVER deleted', async () => {
    const deleted: string[] = [];

    // Ambiguous network timeout -> must NOT delete newly uploaded file
    await expect(
      executeWithSafeAttachmentCommit({
        existingPath: 'u1/v1/old.jpg',
        removeExisting: false,
        hasNewAttachment: true,
        uploadNew: async () => 'u1/v1/new.jpg',
        commitRecord: async () => {
          throw new Error('Network request timed out');
        },
        deleteStorageObject: async (p) => {
          deleted.push(p);
        },
      })
    ).rejects.toThrow('Network request timed out');
    expect(deleted).toEqual([]);

    // Confirmed commit where old path is still referenced elsewhere -> must NOT delete old path
    await executeWithSafeAttachmentCommit({
      existingPath: 'u1/v1/shared.jpg',
      removeExisting: true,
      hasNewAttachment: false,
      uploadNew: async () => '',
      commitRecord: async () => ({ ok: true }),
      deleteStorageObject: async (p) => {
        deleted.push(p);
      },
      isPathStillReferenced: () => true,
    });
    expect(deleted).toEqual([]);
  });

  test('strict per-user storage path guard rejects cross-user and traversal paths', () => {
    expect(() => assertUserOwnedStoragePath('u1', 'u1/v1/fatura-1.jpg')).not.toThrow();
    expect(() => assertUserOwnedStoragePath('u1', 'u2/v1/fatura-1.jpg')).toThrow();
    expect(() => assertUserOwnedStoragePath('u1', 'u1/../u2/secret.jpg')).toThrow();
  });

  test('Keychain crash-safe generation chunks preserve prior session on partial write failure and never fall back to plaintext', async () => {
    const sessionV1 = JSON.stringify({ token: 'A'.repeat(2200) });
    const sessionV2 = JSON.stringify({ token: 'B'.repeat(4000) });

    await secureSessionStorage.setItem('sb-auth', sessionV1);
    expect(await secureSessionStorage.getItem('sb-auth')).toBe(sessionV1);

    // Force failure on chunk 1 of generation 2
    mockFailNextKeychainKey = '__g2__1';
    await expect(
      secureSessionStorage.setItem('sb-auth', sessionV2)
    ).rejects.toThrow('Keychain write failed');

    // Must NOT fall back to plaintext AsyncStorage on native!
    expect(mockAsyncMap.has('sb-auth')).toBe(false);

    // Prior generation 1 session MUST survive intact!
    mockFailNextKeychainKey = null;
    expect(await secureSessionStorage.getItem('sb-auth')).toBe(sessionV1);
  });

  test('local-only OCR rejects remote URLs and falls back cleanly when native module absent', async () => {
    const remoteRes = await recognizeOdometerLocally('https://example.com/odo.jpg', 10000);
    expect(remoteRes.supported).toBe(false);
    expect(remoteRes.candidates).toEqual([]);

    const localRes = await recognizeOdometerLocally('file:///tmp/odo.jpg', 10000);
    expect(localRes.supported).toBe(false);
    expect(localRes.candidates).toEqual([]);
  });
});
