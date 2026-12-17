import type { KVStorage } from './types';

function createMemoryStorage(): KVStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

/**
 * localStorage can throw (private mode, iOS quirks, disabled storage).
 * Probe once and fall back to memory so the game never crashes on boot.
 */
export function localStorageAdapter(): KVStorage {
  try {
    const probe = '__sunset_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch {
    console.warn('[sunset] localStorage unavailable, using memory storage');
    return createMemoryStorage();
  }
}
