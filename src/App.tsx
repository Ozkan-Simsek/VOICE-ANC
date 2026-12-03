import { Component, useCallback, useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Cpu, GraduationCap, Info, Menu, Mic, Moon, RefreshCw, Server, ServerOff, ShieldAlert, Sun } from 'lucide-react';
import { StoreProvider, useStore, type Toast } from './store';
import { ThemeProvider, useTheme } from './theme';
import Sidebar, { NAV } from './components/Sidebar';
import { Badge, cx } from './components/ui';
import Dashboard from './pages/Dashboard';
import AudioAnalysis from './pages/AudioAnalysis';
import AncSimulator from './pages/AncSimulator';
import HealthAnalysis from './pages/HealthAnalysis';
import { getHealth } from './utils/ancApi';

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (this.state.error) {
      return (
        <div className="card space-y-3 border-danger/40 bg-danger-soft p-6 text-danger-ink" role="alert">
          <div className="flex items-center gap-2 text-base font-bold"><AlertTriangle size={18} /> Sayfa oluşturulurken bir hata oluştu</div>
          <pre className="num overflow-auto rounded-lg border border-line bg-card p-3 text-xs text-ink">{this.state.error.message}</pre>
          <button className="btn btn-primary" onClick={() => this.setState({ error: null })}><RefreshCw size={15} /> Yeniden Dene</button>
        </div>
      );
    }
    return this.props.children;
  }
}

function useHashPath() {
  const get = () => (window.location.hash.replace(/^#/, '') || '/');
  const [p, setP] = useState(get);
  useEffect(() => {
    const h = () => setP(get());
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  return p;
}

/** Üst çubuk için Backend DSP bağlantı durumu (mevcut /health uç noktası, salt okunur). */
function useBackendOnline() {
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    const check = () => getHealth().then((h) => alive && setOnline(h.status === 'ok' && h.dsp_engine_ready)).catch(() => alive && setOnline(false));
    check();
    const id = window.setInterval(check, 20000);
    return () => { alive = false; window.clearInterval(id); };
  }, []);
  return online;
}

function useLocalBool(key: string, init: boolean) {
  const [v, setV] = useState<boolean>(() => {
    try { const s = localStorage.getItem(key); return s === null ? init : s === '1'; } catch { return init; }
  });
  useEffect(() => { try { localStorage.setItem(key, v ? '1' : '0'); } catch { /* kota */ } }, [key, v]);
  return [v, setV] as const;
}

export function SirenBanner() {
  const { sirenActive } = useStore();
  if (!sirenActive) return null;
  return (
    <div className="siren-strip no-print" role="alert" aria-live="assertive">
      <div className="flex items-center gap-3 px-4 py-2.5 sm:px-6">
        <span className="siren-dot flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15">
          <ShieldAlert size={18} aria-hidden />
        </span>
        <div className="min-w-0 flex-1 text-sm leading-snug">
          <span className="mr-2 inline-flex items-center rounded-md bg-white px-1.5 py-0.5 text-[11px] font-extrabold tracking-wider text-[#B91C1C]">BYPASS</span>
          <b className="font-bold">Acil durum sireni algılandı.</b>{' '}
          <span className="text-white/90">ANC güvenlik için otomatik şeffaf moda alındı; siren maskelenmeden duyulur.</span>
        </div>
      </div>
    </div>
  );
}

const TOAST_STYLE: Record<Toast['kind'], { icon: typeof Info; bar: string; label: string }> = {
  danger: { icon: ShieldAlert, bar: 'var(--c-danger)', label: 'Kritik' },
  warn: { icon: AlertTriangle, bar: 'var(--c-warn)', label: 'Uyarı' },
  ok: { icon: CheckCircle2, bar: 'var(--c-accent)', label: 'Tamam' },
  info: { icon: Info, bar: 'var(--c-cobalt)', label: 'Bilgi' },
};

function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const dark = theme === 'dark';
  return (
    <button
      type="button" role="switch" aria-checked={dark} onClick={toggle}
      className="flex h-10 shrink-0 items-center gap-1 rounded-full border border-line bg-sunken p-1"
      aria-label={dark ? 'Açık Bilimsel Temaya geç' : 'Koyu Laboratuvar Moduna geç'} title={dark ? 'Koyu Laboratuvar Modu' : 'Açık Bilimsel Tema'}
    >
      <span className={cx('flex h-8 w-8 items-center justify-center rounded-full transition', !dark ? 'bg-card text-warn shadow-sm' : 'text-ink-3')}><Sun size={16} /></span>
      <span className={cx('flex h-8 w-8 items-center justify-center rounded-full transition', dark ? 'bg-card text-cobalt shadow-sm' : 'text-ink-3')}><Moon size={16} /></span>
    </button>
  );
}

function Shell() {
  const path = useHashPath();
  const { micMode, toasts, examMode, sirenActive } = useStore();
  const online = useBackendOnline();
  const [collapsed, setCollapsed] = useLocalBool('seskor-sidebar-collapsed', false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const closeMobile = useCallback(() => setMobileOpen(false), []);
  const current = NAV.find((n) => n.path === path)?.path ?? '/anc-lab';
  const navIndex = NAV.findIndex((n) => n.path === current);
  const Page = { '/anc-lab': AncSimulator, '/genel-bakis': Dashboard, '/ses-bypass': AudioAnalysis, '/saglik-analizi': HealthAnalysis }[current]!;
  const ai = micMode === 'ai';

  useEffect(() => { setMobileOpen(false); window.scrollTo({ top: 0 }); }, [current]);

  return (
    <div className="flex min-h-screen bg-canvas">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[5000] focus:rounded-lg focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:font-semibold">İçeriğe atla</a>
      <Sidebar current={current} collapsed={collapsed} onToggleCollapse={() => setCollapsed(!collapsed)} mobileOpen={mobileOpen} onCloseMobile={closeMobile} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-[1000]">
          <SirenBanner />
          <header className="no-print flex h-16 items-center gap-3 border-b border-line bg-card/90 px-3 backdrop-blur-md sm:px-5">
            <button className="btn btn-ghost btn-icon shrink-0 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Menüyü aç" aria-controls="app-sidebar" aria-expanded={mobileOpen}>
              <Menu size={18} />
            </button>
            <div className="min-w-0 flex-1">
              <div className="num hidden text-[10px] font-semibold tracking-[0.12em] text-ink-3 sm:block">SESKOR 2.0 / MODÜL 0{navIndex + 1}</div>
              <h1 className="truncate text-base font-bold leading-tight text-ink sm:text-[17px]">{NAV[navIndex]?.label}</h1>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2" aria-label="Sistem durumu">
              {online === null ? (
                <Badge tone="neutral" icon={Server} title="Backend DSP durumu kontrol ediliyor"><span className="hidden md:inline">DSP kontrol…</span></Badge>
              ) : online ? (
                <Badge tone="accent" icon={Server} title="Python FxNLMS backend bağlı"><span className="hidden md:inline">DSP Bağlı</span></Badge>
              ) : (
                <Badge tone="danger" icon={ServerOff} title="Python FxNLMS backend'ine ulaşılamıyor"><span className="hidden md:inline">DSP Çevrimdışı</span></Badge>
              )}
              {micMode === 'loading' ? (
                <Badge tone="cobalt" icon={Cpu} title="MediaPipe YAMNet modeli yükleniyor"><span className="hidden lg:inline">Model yükleniyor…</span></Badge>
              ) : ai ? (
                <Badge tone="accent" icon={Mic} title="MediaPipe YAMNet canlı sınıflandırma"><span className="hidden lg:inline">YAMNet Canlı</span></Badge>
              ) : (
                <Badge tone="warn" icon={AlertTriangle} title="Simülasyon Modu Aktif"><span className="hidden lg:inline">Simülasyon</span></Badge>
              )}
              <Badge tone={examMode ? 'cobalt' : 'neutral'} icon={GraduationCap} title={examMode ? 'Sınav Modu açık: maksimum izolasyon' : 'Normal ders modu'}>
                <span className="hidden xl:inline">{examMode ? 'Sınav Modu' : 'Ders Modu'}</span>
              </Badge>
              {sirenActive && <Badge tone="danger" solid icon={ShieldAlert} className="hidden sm:inline-flex">BYPASS</Badge>}
              <span className="mx-0.5 hidden h-6 w-px bg-line sm:block" aria-hidden />
              <ThemeToggle />
            </div>
          </header>
        </div>
        <main id="main" className="min-w-0 flex-1 p-3 sm:p-5 xl:p-6">
          <div className="mx-auto max-w-[1680px]">
            <ErrorBoundary key={current}><Page /></ErrorBoundary>
          </div>
        </main>
      </div>
      <div className="no-print fixed right-3 bottom-3 z-[3000] w-[min(360px,calc(100vw-24px))] space-y-2" aria-live="polite">
        {toasts.map((t) => {
          const st = TOAST_STYLE[t.kind];
          return (
            <div key={t.id} className="toast-in card flex items-start gap-3 overflow-hidden p-3 pl-0 shadow-xl" role={t.kind === 'danger' ? 'alert' : 'status'}>
              <span className="w-1 self-stretch rounded-r-full" style={{ background: st.bar }} aria-hidden />
              <st.icon size={18} className="mt-0.5 shrink-0" style={{ color: st.bar }} aria-hidden />
              <div className="min-w-0 flex-1 text-sm leading-snug text-ink">
                <span className="eyebrow mr-1.5">{st.label}</span>{t.msg}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <StoreProvider>
        <Shell />
      </StoreProvider>
    </ThemeProvider>
  );
}
