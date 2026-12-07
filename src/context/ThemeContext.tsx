import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { WorkspaceMode } from '@/types';

export type Theme = 'dark' | 'light';

interface ThemeContextValue {
  theme: Theme;
  setTheme: (t: Theme) => void;
  toggleTheme: () => void;
  workspaceMode: WorkspaceMode;
  setWorkspaceMode: (mode: WorkspaceMode) => void;
  toggleWorkspaceMode: () => void;
}

const STORAGE_KEY = 'coinance.theme.v1';
const LEGACY_STORAGE_KEY = 'novax.theme.v1';
const WORKSPACE_MODE_STORAGE_KEY = 'coinance.workspaceMode.v1';
const ThemeContext = createContext<ThemeContextValue | null>(null);

function getInitialTheme(): Theme {
  try {
    const saved = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    /* ignore storage errors */
  }
  return 'dark';
}

function getInitialWorkspaceMode(): WorkspaceMode {
  try {
    const saved = localStorage.getItem(WORKSPACE_MODE_STORAGE_KEY);
    if (saved === 'pro' || saved === 'simple') return saved;
  } catch {
    /* ignore storage errors */
  }
  return 'pro';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(getInitialTheme);
  const [workspaceMode, setWorkspaceModeState] = useState<WorkspaceMode>(getInitialWorkspaceMode);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#0B0E11' : '#F2F3F8');
    }
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(WORKSPACE_MODE_STORAGE_KEY, workspaceMode);
    } catch {
      /* ignore */
    }
  }, [workspaceMode]);

  const setTheme = useCallback((t: Theme) => setThemeState(t), []);
  const toggleTheme = useCallback(
    () => setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark')),
    [],
  );

  const setWorkspaceMode = useCallback((mode: WorkspaceMode) => setWorkspaceModeState(mode), []);
  const toggleWorkspaceMode = useCallback(
    () => setWorkspaceModeState((prev) => (prev === 'pro' ? 'simple' : 'pro')),
    [],
  );

  const value = useMemo(
    () => ({
      theme,
      setTheme,
      toggleTheme,
      workspaceMode,
      setWorkspaceMode,
      toggleWorkspaceMode,
    }),
    [theme, setTheme, toggleTheme, workspaceMode, setWorkspaceMode, toggleWorkspaceMode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within a ThemeProvider');
  return ctx;
}
