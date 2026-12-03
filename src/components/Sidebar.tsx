import { useEffect } from 'react';
import { Activity, AudioWaveform, ChevronsLeft, ChevronsRight, HeartPulse, School, X } from 'lucide-react';
import { cx } from './ui';

export const NAV = [
  { path: '/anc-lab', label: 'Sınıf / Pencere ANC Lab', short: 'ANC Lab', icon: School },
  { path: '/genel-bakis', label: 'Genel Bakış & Ankara Haritası', short: 'Genel Bakış', icon: Activity },
  { path: '/ses-bypass', label: 'Canlı Ses & Bypass Analizi', short: 'Canlı Ses', icon: AudioWaveform },
  { path: '/saglik-analizi', label: 'Sağlık & DSÖ Analizi', short: 'Sağlık & DSÖ', icon: HeartPulse },
];

/** Dalga + ters faz dalga: yıkıcı girişimi simgeleyen marka işareti. */
export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <span className="flex shrink-0 items-center justify-center rounded-[11px] bg-ink text-canvas" style={{ width: size, height: size }} aria-hidden>
      <svg width={size * 0.66} height={size * 0.66} viewBox="0 0 24 24" fill="none">
        <path d="M2 12c2.2 0 2.2-6 4.4-6s2.2 12 4.4 12 2.2-12 4.4-12 2.2 12 4.4 12S21.8 12 22 12" stroke="#60A5FA" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M2 12c2.2 0 2.2 6 4.4 6s2.2-12 4.4-12 2.2 12 4.4 12 2.2-12 4.4-12S21.8 12 22 12" stroke="#2DD4BF" strokeWidth="1.8" strokeLinecap="round" opacity=".9" />
        <path d="M2 12h20" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </span>
  );
}

interface Props {
  current: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export default function Sidebar({ current, collapsed, onToggleCollapse, mobileOpen, onCloseMobile }: Props) {
  useEffect(() => {
    if (!mobileOpen) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseMobile(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [mobileOpen, onCloseMobile]);

  const rail = collapsed && !mobileOpen;

  return (
    <>
      {/* Mobil / tablet arka plan örtüsü */}
      <div
        className={cx('no-print fixed inset-0 z-[1090] bg-[#020617]/50 backdrop-blur-[2px] transition-opacity lg:hidden', mobileOpen ? 'opacity-100' : 'pointer-events-none opacity-0')}
        onClick={onCloseMobile}
        aria-hidden
      />
      <aside
        id="app-sidebar"
        aria-label="Ana gezinme"
        className={cx(
          'no-print fixed inset-y-0 left-0 z-[1100] flex flex-col border-r border-line bg-card transition-[transform,width] duration-200 ease-out',
          'lg:sticky lg:top-0 lg:z-30 lg:h-screen lg:translate-x-0',
          mobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full',
          rail ? 'w-[76px]' : 'w-[272px]',
        )}
      >
        <div className={cx('flex h-16 shrink-0 items-center border-b border-line', rail ? 'justify-center px-2' : 'justify-between gap-2 px-4')}>
          <a href="#/anc-lab" className="flex min-w-0 items-center gap-2.5 rounded-lg" title="SESKOR 2.0">
            <BrandMark />
            {!rail && (
              <span className="min-w-0">
                <span className="flex items-baseline gap-1.5 text-[17px] font-extrabold tracking-tight text-ink">
                  SESKOR <span className="num text-xs font-semibold text-accent">2.0</span>
                </span>
                <span className="block truncate text-[11px] font-medium text-ink-3">Pencere ANC Platformu</span>
              </span>
            )}
          </a>
          <button className="btn btn-quiet btn-icon lg:hidden" onClick={onCloseMobile} aria-label="Menüyü kapat"><X size={18} /></button>
        </div>

        {!rail && <div className="eyebrow px-5 pt-5 pb-2">Modüller</div>}
        <nav className={cx('flex-1 space-y-1 overflow-y-auto', rail ? 'px-3 pt-4' : 'px-3')}>
          {NAV.map(({ path, label, icon: Icon }, i) => {
            const active = current === path;
            return (
              <a
                key={path}
                href={`#${path}`}
                onClick={onCloseMobile}
                aria-current={active ? 'page' : undefined}
                title={rail ? label : undefined}
                className={cx(
                  'group relative flex min-h-[44px] items-center gap-3 rounded-xl text-sm font-semibold transition-colors',
                  rail ? 'justify-center px-0' : 'px-3',
                  active ? 'bg-accent-soft text-accent-ink' : 'text-ink-2 hover:bg-sunken hover:text-ink',
                )}
              >
                <span className={cx('absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full transition-opacity', active ? 'bg-accent opacity-100' : 'opacity-0')} aria-hidden />
                <Icon size={19} strokeWidth={active ? 2.4 : 2} aria-hidden className="shrink-0" />
                {!rail && (
                  <>
                    <span className="min-w-0 flex-1 leading-tight">{label}</span>
                    <span className={cx('num text-[10px]', active ? 'text-accent-ink' : 'text-ink-3')}>0{i + 1}</span>
                  </>
                )}
              </a>
            );
          })}
        </nav>

        {!rail && (
          <div className="mx-3 mb-3 rounded-xl border border-line bg-sunken p-3">
            <div className="eyebrow mb-1">DSP Motoru</div>
            <p className="text-xs leading-relaxed text-ink-2">
              ANC sonuçları Python backend'inde gerçek zaman-domeni <b className="text-ink">FxNLMS</b> algoritmasıyla hesaplanır; sahte/sabit değer kullanılmaz.
            </p>
          </div>
        )}
        <div className={cx('hidden border-t border-line p-3 lg:flex', rail ? 'justify-center' : 'justify-end')}>
          <button className="btn btn-quiet btn-icon" onClick={onToggleCollapse} aria-label={rail ? 'Menüyü genişlet' : 'Menüyü daralt'} title={rail ? 'Genişlet' : 'Daralt'}>
            {rail ? <ChevronsRight size={18} /> : <ChevronsLeft size={18} />}
          </button>
        </div>
      </aside>
    </>
  );
}
