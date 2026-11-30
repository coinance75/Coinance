import { useCallback, useState } from 'react';

const STORAGE_KEY = 'coinance.favorites.v1';
const LEGACY_STORAGE_KEY = 'novax.favorites.v1';

function readStore(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as string[];
    return new Set(arr);
  } catch {
    return new Set();
  }
}

function writeStore(set: Set<string>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...set]));
  } catch {
    /* ignore quota errors */
  }
}

/**
 * Local-only favorites store. Persisted to localStorage so the star toggle on
 * markets survives reloads. Swappable for a Supabase-backed store later.
 */
export function useFavorites() {
  const [favorites, setFavorites] = useState<Set<string>>(() => readStore());

  const toggle = useCallback((symbol: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(symbol)) next.delete(symbol);
      else next.add(symbol);
      writeStore(next);
      return next;
    });
  }, []);

  const has = useCallback((symbol: string) => favorites.has(symbol), [favorites]);

  return { favorites, toggle, has };
}
