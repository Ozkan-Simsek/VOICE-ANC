import { Activity, AudioWaveform, HeartPulse, School, ShieldCheck } from 'lucide-react';

export const NAV = [
  { path: '/anc-lab', label: 'Sınıf / Pencere ANC Lab', icon: School },
  { path: '/genel-bakis', label: 'Genel Bakış & Ankara Haritası', icon: Activity },
  { path: '/ses-bypass', label: 'Canlı Ses & Bypass Analizi', icon: AudioWaveform },
  { path: '/saglik-analizi', label: 'Sağlık & DSÖ Analizi', icon: HeartPulse },
];

export default function Sidebar({ current }: { current: string }) {
  return (
    <aside className="no-print w-64 shrink-0 bg-navy text-slate-200 flex flex-col sticky top-0 h-screen overflow-y-auto">
      <div className="px-5 py-5 border-b border-slate-700/60">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-cobalt flex items-center justify-center"><ShieldCheck size={20} className="text-white" /></div>
          <div>
            <div className="text-white font-extrabold tracking-wide text-lg leading-none">SESKOR <span className="text-teal-300 text-sm">2.0</span></div>
            <div className="text-[10px] text-slate-400 mt-1 leading-tight">Sınıf & Pencere ANC Gürültü Engelleme Platformu</div>
          </div>
        </div>
      </div>
      <nav className="flex-1 p-3 space-y-1">
        {NAV.map(({ path, label, icon: Icon }) => {
          const active = current === path;
          return (
            <a key={path} href={`#${path}`}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${active ? 'bg-cobalt text-white shadow' : 'hover:bg-slate-800 text-slate-300'}`}>
              <Icon size={18} /> {label}
            </a>
          );
        })}
      </nav>
      <div className="p-4 text-[11px] text-slate-500 border-t border-slate-700/60 leading-relaxed">
        ANC sonuçları Python backend'inde gerçek zaman-domeni FxNLMS algoritmasıyla hesaplanır; sahte/sabit değer kullanılmaz.
      </div>
    </aside>
  );
}
