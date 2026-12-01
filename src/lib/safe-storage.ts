import type { PersistStorage, StorageValue } from 'zustand/middleware';
import type { z } from 'zod';

export interface SyncStateStorage {
  getItem: (name: string) => string | null;
  setItem: (name: string, value: string) => void;
  removeItem: (name: string) => void;
}

const memoryLocal = new Map<string, string>();
const memorySession = new Map<string, string>();

function readBrowserStorage(type: 'local' | 'session'): Storage | null {
  if (typeof window === 'undefined') {
    return null;
  }
  return type === 'local' ? window.localStorage : window.sessionStorage;
}

function createSafeStateStorage(type: 'local' | 'session'): SyncStateStorage {
  const fallback = type === 'local' ? memoryLocal : memorySession;
  const pendingChanges = new Set<string>();
  return {
    getItem(name: string): string | null {
      if (!pendingChanges.has(name)) {
        try {
          const store = readBrowserStorage(type);
          if (store) return store.getItem(name);
        } catch {
          // Use the last in-memory value when browser storage cannot be read.
        }
      }
      return fallback.get(name) ?? null;
    },
    setItem(name: string, value: string): void {
      fallback.set(name, value);
      try {
        readBrowserStorage(type)?.setItem(name, value);
        pendingChanges.delete(name);
      } catch {
        pendingChanges.add(name);
      }
    },
    removeItem(name: string): void {
      fallback.delete(name);
      try {
        readBrowserStorage(type)?.removeItem(name);
        pendingChanges.delete(name);
      } catch {
        pendingChanges.add(name);
      }
    },
  };
}

export const safeLocalStorage: SyncStateStorage = createSafeStateStorage('local');
export const safeSessionStorage: SyncStateStorage = createSafeStateStorage('session');

export function createValidatedLocalPersistStorage<TState>(
  schema: z.ZodType<TState>,
): PersistStorage<TState> {
  return {
    getItem(name: string): StorageValue<TState> | null {
      const raw = safeLocalStorage.getItem(name);
      if (!raw) return null;
      try {
        const parsed = JSON.parse(raw) as { state?: unknown; version?: number };
        const validated = schema.safeParse(parsed?.state);
        if (!validated.success) {
          safeLocalStorage.removeItem(name);
          return null;
        }
        return {
          state: validated.data,
          version: typeof parsed.version === 'number' ? parsed.version : 1,
        };
      } catch {
        safeLocalStorage.removeItem(name);
        return null;
      }
    },
    setItem(name: string, value: StorageValue<TState>): void {
      safeLocalStorage.setItem(name, JSON.stringify(value));
    },
    removeItem(name: string): void {
      safeLocalStorage.removeItem(name);
    },
  };
}
