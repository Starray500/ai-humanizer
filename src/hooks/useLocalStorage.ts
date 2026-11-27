import { useCallback, useEffect, useState } from 'react';

/**
 * Like useState, but the value is also saved in localStorage, so it
 * survives a page reload.
 *
 * - `revive` turns whatever is in storage (it may be old or broken) into a
 *   good value, fixing field by field. So after an update to the app, old
 *   settings still load instead of crashing or being thrown away.
 * - If another tab changes the same key, this tab updates too.
 */
export function useLocalStorage<T>(key: string, initial: T, revive: (raw: unknown) => T = (raw) => raw as T) {
  const read = useCallback((): T => {
    try {
      const raw = window.localStorage.getItem(key);
      return raw === null ? initial : revive(JSON.parse(raw));
    } catch {
      return initial;
    }
    // `initial` and `revive` are treated as constants on purpose: callers pass fixed values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // A function in useState runs only on the first render ("lazy initial state"),
  // so we don't read and parse localStorage on every render.
  const [value, setValue] = useState<T>(read);

  // Saving is a side effect, so it lives in useEffect, not inside setValue.
  // (Browsers don't fire a "storage" event when the value is unchanged, so two tabs can't ping-pong.)
  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Storage full or blocked: keep the value in memory only.
    }
  }, [key, value]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) setValue(read());
    };
    window.addEventListener('storage', onStorage);
    // Cleanup: remove the listener when the component unmounts or the key changes.
    return () => window.removeEventListener('storage', onStorage);
  }, [key, read]);

  return [value, setValue] as const;
}
