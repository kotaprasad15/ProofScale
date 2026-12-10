import React,{ createContext,useContext,useEffect,useLayoutEffect,useState } from 'react';
type Theme = 'dark' | 'light';
const KEY = 'ratecap_theme';
const systemTheme = (): Theme => window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
function savedTheme(): Theme | null {
  try { const value = localStorage.getItem(KEY); return value === 'dark' || value === 'light' ? value : null; } catch { return null; }
}
const ThemeContext = createContext<{ theme: Theme; toggleTheme: () => void; setTheme: (theme: Theme) => void } | null>(null);
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreference] = useState<Theme | null>(savedTheme);
  const [system, setSystem] = useState(systemTheme);
  const theme = preference ?? system;
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.classList.toggle('light', theme === 'light');
    document.documentElement.style.colorScheme = theme;
  }, [theme]);
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: light)');
    const syncSystem = () => setSystem(systemTheme());
    const syncStorage = (event: StorageEvent) => { if (event.key === KEY || event.key === null) setPreference(savedTheme()); };
    media.addEventListener('change', syncSystem);
    window.addEventListener('storage', syncStorage);
    return () => { media.removeEventListener('change', syncSystem); window.removeEventListener('storage', syncStorage); };
  }, []);
  const setTheme = (next: Theme) => {
    setPreference(next);
    try { localStorage.setItem(KEY, next); } catch { /* In-memory theme works without storage. */ }
  };
  return <ThemeContext.Provider value={{ theme, setTheme, toggleTheme: () => setTheme(theme === 'dark' ? 'light' : 'dark') }}>{children}</ThemeContext.Provider>;
}
export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('Theme controls require ThemeProvider');
  return context;
}
