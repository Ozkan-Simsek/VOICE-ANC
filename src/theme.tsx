import { createContext, useCallback, useContext, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';

export type ThemeName = 'light' | 'dark';
const KEY = 'seskor-theme';

/** Kartlar içindeki (enstrüman dışı) grafiklerin temaya duyarlı renkleri. */
export interface ChartTheme {
  grid: string;
  axis: string;
  axisLine: string;
  cobalt: string;
  accent: string;
  warn: string;
  danger: string;
  ok: string;
  tooltip: { contentStyle: CSSProperties; labelStyle: CSSProperties; itemStyle: CSSProperties; cursor: { fill?: string; stroke?: string } };
}

/** Koyu enstrüman çerçeveleri (osiloskop, FFT) için sabit, yüksek kontrastlı palet. */
export const INSTRUMENT = {
  bg: '#070D1A',
  grid: 'rgba(148,163,184,0.16)',
  axis: '#94A3B8',
  ink: '#E2E8F0',
  blue: '#60A5FA',
  teal: '#2DD4BF',
  amber: '#FBBF24',
  red: '#F87171',
  green: '#4ADE80',
  tooltip: {
    contentStyle: { background: '#0C1527', border: '1px solid #1C2A44', borderRadius: 10, color: '#E2E8F0', fontFamily: 'JetBrains Mono, ui-monospace, monospace', fontSize: 12 },
    labelStyle: { color: '#94A3B8', marginBottom: 4 },
    itemStyle: { color: '#E2E8F0' },
    cursor: { stroke: 'rgba(148,163,184,0.4)' },
  },
} as const;

const LIGHT: ChartTheme = {
  grid: '#E3E9F1', axis: '#56667C', axisLine: '#C2CEDC',
  cobalt: '#1D4ED8', accent: '#0F766E', warn: '#B45309', danger: '#DC2626', ok: '#15803D',
  tooltip: {
    contentStyle: { background: '#FFFFFF', border: '1px solid #DCE4EE', borderRadius: 10, color: '#0B1626', fontFamily: 'JetBrains Mono, ui-monospace, monospace', fontSize: 12, boxShadow: '0 8px 24px -12px rgba(15,23,42,.25)' },
    labelStyle: { color: '#56667C', marginBottom: 4 },
    itemStyle: { color: '#0B1626' },
    cursor: { fill: 'rgba(29,78,216,0.06)', stroke: '#C2CEDC' },
  },
};
const DARK: ChartTheme = {
  grid: '#1E2C47', axis: '#8C9DB6', axisLine: '#2F4268',
  cobalt: '#60A5FA', accent: '#2DD4BF', warn: '#F59E0B', danger: '#F87171', ok: '#4ADE80',
  tooltip: {
    contentStyle: { background: '#0D1628', border: '1px solid #22314D', borderRadius: 10, color: '#E9EFF8', fontFamily: 'JetBrains Mono, ui-monospace, monospace', fontSize: 12 },
    labelStyle: { color: '#8C9DB6', marginBottom: 4 },
    itemStyle: { color: '#E9EFF8' },
    cursor: { fill: 'rgba(96,165,250,0.08)', stroke: '#2F4268' },
  },
};

interface ThemeCtx { theme: ThemeName; toggle: () => void; chart: ChartTheme }
const Ctx = createContext<ThemeCtx | null>(null);

function initial(): ThemeName {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'dark' || v === 'light') return v;
  } catch { /* erişim yok */ }
  return 'light';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeName>(initial);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try { localStorage.setItem(KEY, theme); } catch { /* kota */ }
  }, [theme]);
  const toggle = useCallback(() => setTheme((t) => (t === 'dark' ? 'light' : 'dark')), []);
  const value = useMemo(() => ({ theme, toggle, chart: theme === 'dark' ? DARK : LIGHT }), [theme, toggle]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme() {
  const c = useContext(Ctx);
  if (!c) throw new Error('ThemeProvider yok');
  return c;
}
