const mockAsyncStoreMap = new Map<string, string>();
const mockSecureStoreMap = new Map<string, string>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (k: string) => mockAsyncStoreMap.get(k) ?? null),
  setItem: jest.fn(async (k: string, v: string) => {
    mockAsyncStoreMap.set(k, v);
  }),
  removeItem: jest.fn(async (k: string) => {
    mockAsyncStoreMap.delete(k);
  }),
}));

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (k: string) => mockSecureStoreMap.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => {
    mockSecureStoreMap.set(k, v);
  }),
  deleteItemAsync: jest.fn(async (k: string) => {
    mockSecureStoreMap.delete(k);
  }),
}));

import {
  computeBackoffMs,
  enqueueMutation,
  flushOfflineQueue,
  loadConflicts,
  loadQueue,
  loadUserCache,
  saveUserCache,
} from '../lib/offlineQueue';
import { secureSessionStorage } from '../lib/secureStorage';

describe('Offline queue (restart, backoff, conflict, auth guard) & SecureStore migration', () => {
  beforeEach(() => {
    mockAsyncStoreMap.clear();
    mockSecureStoreMap.clear();
  });

  test('persists cache and queue per user across restart with strict user isolation', async () => {
    await saveUserCache('user-A', {
      vehicles: [],
      records: [],
      documents: [],
      fuelLogs: [],
      templates: [],
      updatedAt: '2026-12-25T10:00:00Z',
    });

    await enqueueMutation('user-A', {
      id: 'q1',
      clientRequestId: 'req-1',
      userId: 'user-A',
      entity: 'vehicle',
      action: 'create',
      payload: { make: 'Honda', model: 'Civic', mileage: 10000 },
      createdAt: '2026-12-25T10:00:00Z',
      attempts: 0,
      nextRetryAt: 0,
    });

    expect(await loadUserCache('user-A')).not.toBeNull();
    expect(await loadUserCache('user-B')).toBeNull();
    expect(await loadQueue('user-A')).toHaveLength(1);
    expect(await loadQueue('user-B')).toHaveLength(0);
  });

  test('retries transient errors with exponential backoff and captures VERSION_CONFLICT without losing local data', async () => {
    expect(computeBackoffMs(1)).toBe(2000);
    expect(computeBackoffMs(2)).toBe(4000);
    expect(computeBackoffMs(10)).toBe(60000);

    await enqueueMutation('user-A', {
      id: 'q-net',
      clientRequestId: 'req-net',
      userId: 'user-A',
      entity: 'fuel',
      action: 'create',
      payload: { liters: 30 },
      createdAt: '2026-12-25T10:00:00Z',
      attempts: 0,
      nextRetryAt: 0,
    });

    await enqueueMutation('user-A', {
      id: 'q-conflict',
      clientRequestId: 'req-conflict',
      userId: 'user-A',
      entity: 'vehicle',
      action: 'update',
      entityId: 'veh-1',
      expectedVersion: 1,
      payload: { make: 'Honda', model: 'Civic', mileage: 50000 },
      createdAt: '2026-12-25T10:00:01Z',
      attempts: 0,
      nextRetryAt: 0,
    });

    const summary = await flushOfflineQueue(
      'user-A',
      {
        getCurrentUserId: () => 'user-A',
        executeItem: async (item) => {
          if (item.id === 'q-net') throw new Error('Network request failed');
          if (item.id === 'q-conflict') throw new Error('VERSION_CONFLICT: stale');
        },
        fetchServerSnapshot: async () => ({ id: 'veh-1', version: 2, mileage: 52000 }),
      },
      1_000_000
    );

    expect(summary.processed).toBe(0);
    expect(summary.remaining).toBe(1);
    expect(summary.conflictsAdded).toBe(1);

    const remaining = await loadQueue('user-A');
    expect(remaining[0].attempts).toBe(1);
    expect(remaining[0].nextRetryAt).toBe(1_002_000);

    const conflicts = await loadConflicts('user-A');
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].localPayload).toEqual({
      make: 'Honda',
      model: 'Civic',
      mileage: 50000,
    });
    expect(conflicts[0].serverSnapshot).toEqual({
      id: 'veh-1',
      version: 2,
      mileage: 52000,
    });
  });

  test('aborts queue flush immediately on mid-flight auth user change (stale auth guard)', async () => {
    await enqueueMutation('user-A', {
      id: 'q1',
      clientRequestId: 'req-1',
      userId: 'user-A',
      entity: 'fuel',
      action: 'create',
      createdAt: '2026-12-25T10:00:00Z',
      attempts: 0,
      nextRetryAt: 0,
    });
    await enqueueMutation('user-A', {
      id: 'q2',
      clientRequestId: 'req-2',
      userId: 'user-A',
      entity: 'fuel',
      action: 'create',
      createdAt: '2026-12-25T10:00:01Z',
      attempts: 0,
      nextRetryAt: 0,
    });

    let activeUser: string | null = 'user-A';
    const executed: string[] = [];

    const summary = await flushOfflineQueue('user-A', {
      getCurrentUserId: () => activeUser,
      executeItem: async (item) => {
        executed.push(item.id);
        activeUser = 'user-B'; // User switched mid-flight!
      },
    });

    expect(summary.abortedDueToAuthChange).toBe(true);
    expect(executed).toEqual(['q1']);
    expect(await loadQueue('user-A')).toHaveLength(1);
  });

  test('migrates legacy large AsyncStorage session into chunked SecureStore and removes plaintext copy', async () => {
    const syntheticLargeSession = JSON.stringify({
      access_token: 'x'.repeat(2600),
      refresh_token: 'y'.repeat(200),
    });
    mockAsyncStoreMap.set('sb-project-auth-token', syntheticLargeSession);

    const read1 = await secureSessionStorage.getItem('sb-project-auth-token');
    expect(read1).toBe(syntheticLargeSession);
    // Legacy plaintext copy removed
    expect(mockAsyncStoreMap.has('sb-project-auth-token')).toBe(false);
    // Re-read strictly from chunked SecureStore
    const read2 = await secureSessionStorage.getItem('sb-project-auth-token');
    expect(read2).toBe(syntheticLargeSession);
  });
});
