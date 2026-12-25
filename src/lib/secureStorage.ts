import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const CHUNK_SIZE = 1800; // Safely below iOS/Android 2048-byte SecureStore limit
const PTR_SUFFIX = '__ptr';
const LEGACY_CHUNK_COUNT_SUFFIX = '__chunks';

interface ChunkPointer {
  gen: number;
  count: number;
}

const keyLocks = new Map<string, Promise<unknown>>();

function withKeyLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = keyLocks.get(key) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  const cleanup = () => {
    if (keyLocks.get(key) === next) {
      keyLocks.delete(key);
    }
  };
  keyLocks.set(key, next);
  next.then(cleanup, cleanup);
  return next;
}

function sanitizeKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function isNativePlatform(): boolean {
  return Platform.OS === 'ios' || Platform.OS === 'android';
}

function chunkKey(baseKey: string, gen: number, index: number): string {
  return `${baseKey}__g${gen}__${index}`;
}

async function readPointer(baseKey: string): Promise<ChunkPointer | null> {
  const raw = await SecureStore.getItemAsync(`${baseKey}${PTR_SUFFIX}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ChunkPointer>;
    if (
      typeof parsed.gen === 'number' &&
      typeof parsed.count === 'number' &&
      parsed.count > 0
    ) {
      return { gen: parsed.gen, count: parsed.count };
    }
    return null;
  } catch {
    return null;
  }
}

async function deleteGenerationChunks(
  baseKey: string,
  ptr: ChunkPointer
): Promise<void> {
  for (let i = 0; i < ptr.count; i += 1) {
    await SecureStore.deleteItemAsync(chunkKey(baseKey, ptr.gen, i)).catch(
      () => {}
    );
  }
}

async function cleanupLegacyUnversionedSecureKeys(
  baseKey: string
): Promise<void> {
  const legacyCountRaw = await SecureStore.getItemAsync(
    `${baseKey}${LEGACY_CHUNK_COUNT_SUFFIX}`
  ).catch(() => null);
  if (legacyCountRaw) {
    const count = Number.parseInt(legacyCountRaw, 10);
    if (Number.isFinite(count) && count > 0) {
      for (let i = 0; i < count; i += 1) {
        await SecureStore.deleteItemAsync(`${baseKey}__${i}`).catch(() => {});
      }
    }
    await SecureStore.deleteItemAsync(
      `${baseKey}${LEGACY_CHUNK_COUNT_SUFFIX}`
    ).catch(() => {});
  }
  await SecureStore.deleteItemAsync(baseKey).catch(() => {});
}

/**
 * Crash-safe generation-numbered chunked write:
 * 1. Writes all new chunks under a fresh generation number (gen = prev.gen + 1).
 * 2. Atomically updates `${baseKey}__ptr` ONLY AFTER all new chunks succeed.
 * 3. Only AFTER pointer update succeeds, cleans up the previous generation's chunks.
 * If a crash or Keychain error occurs mid-write, the old pointer & old chunks remain intact!
 */
async function writeCrashSafeSecure(
  rawKey: string,
  value: string
): Promise<void> {
  const baseKey = sanitizeKey(rawKey);
  const prevPtr = await readPointer(baseKey).catch(() => null);
  const nextGen = (prevPtr?.gen ?? 0) + 1;
  const count = Math.max(1, Math.ceil(value.length / CHUNK_SIZE));
  const writtenIndices: number[] = [];

  try {
    for (let i = 0; i < count; i += 1) {
      const slice = value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      await SecureStore.setItemAsync(chunkKey(baseKey, nextGen, i), slice);
      writtenIndices.push(i);
    }

    // Atomic pointer flip
    await SecureStore.setItemAsync(
      `${baseKey}${PTR_SUFFIX}`,
      JSON.stringify({ gen: nextGen, count })
    );
  } catch (err) {
    // Roll back only the partially written new generation; previous generation stays intact!
    for (const idx of writtenIndices) {
      await SecureStore.deleteItemAsync(chunkKey(baseKey, nextGen, idx)).catch(
        () => {}
      );
    }
    throw err;
  }

  // Pointer is committed; now safely garbage-collect previous generation and any legacy keys
  if (prevPtr) {
    await deleteGenerationChunks(baseKey, prevPtr);
  }
  await cleanupLegacyUnversionedSecureKeys(baseKey);
}

async function readCrashSafeSecure(rawKey: string): Promise<string | null> {
  const baseKey = sanitizeKey(rawKey);
  const ptr = await readPointer(baseKey);
  if (ptr) {
    const parts: string[] = [];
    for (let i = 0; i < ptr.count; i += 1) {
      const chunk = await SecureStore.getItemAsync(
        chunkKey(baseKey, ptr.gen, i)
      );
      if (chunk === null) return null;
      parts.push(chunk);
    }
    return parts.join('');
  }

  // Compatibility read for earlier unversioned chunk format or single-key SecureStore
  const legacyCountRaw = await SecureStore.getItemAsync(
    `${baseKey}${LEGACY_CHUNK_COUNT_SUFFIX}`
  );
  if (legacyCountRaw) {
    const count = Number.parseInt(legacyCountRaw, 10);
    if (Number.isFinite(count) && count > 0) {
      const parts: string[] = [];
      for (let i = 0; i < count; i += 1) {
        const chunk = await SecureStore.getItemAsync(`${baseKey}__${i}`);
        if (chunk === null) return null;
        parts.push(chunk);
      }
      return parts.join('');
    }
  }

  return SecureStore.getItemAsync(baseKey);
}

async function removeCrashSafeSecure(rawKey: string): Promise<void> {
  const baseKey = sanitizeKey(rawKey);
  const ptr = await readPointer(baseKey).catch(() => null);
  await SecureStore.deleteItemAsync(`${baseKey}${PTR_SUFFIX}`).catch(() => {});
  if (ptr) {
    await deleteGenerationChunks(baseKey, ptr);
  }
  await cleanupLegacyUnversionedSecureKeys(baseKey);
}

/**
 * Hardened Supabase Auth storage adapter:
 * - Serialized per-key get/set/remove.
 * - Crash-safe generation chunks + atomic pointer on iOS Keychain / Android Keystore.
 * - NEVER silently falls back to plaintext AsyncStorage on native (iOS/Android) Keychain errors.
 * - Transparently migrates legacy v1.0.1 AsyncStorage sessions on read and removes the
 *   plaintext copy ONLY AFTER SecureStore commit succeeds.
 * - Never logs tokens or secret values.
 */
export const secureSessionStorage = {
  getItem(key: string): Promise<string | null> {
    return withKeyLock(key, async () => {
      if (!isNativePlatform()) {
        return AsyncStorage.getItem(key);
      }

      const secureVal = await readCrashSafeSecure(key).catch(() => null);
      if (secureVal !== null) {
        return secureVal;
      }

      // One-time safe migration from legacy v1.0.1 AsyncStorage
      const legacyVal = await AsyncStorage.getItem(key).catch(() => null);
      if (legacyVal !== null) {
        try {
          await writeCrashSafeSecure(key, legacyVal);
          await AsyncStorage.removeItem(key).catch(() => {});
        } catch {
          // Do not delete legacy value if Keychain migration failed, preserving session read
        }
        return legacyVal;
      }

      return null;
    });
  },

  setItem(key: string, value: string): Promise<void> {
    return withKeyLock(key, async () => {
      if (!isNativePlatform()) {
        await AsyncStorage.setItem(key, value);
        return;
      }

      // Strict: NEVER silently persist new native tokens to plaintext AsyncStorage on failure
      await writeCrashSafeSecure(key, value);
      await AsyncStorage.removeItem(key).catch(() => {});
    });
  },

  removeItem(key: string): Promise<void> {
    return withKeyLock(key, async () => {
      if (isNativePlatform()) {
        await removeCrashSafeSecure(key);
      }
      await AsyncStorage.removeItem(key).catch(() => {});
    });
  },
};
