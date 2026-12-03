import { ArrowRight, Mic, Cpu, Speaker, Volume2, Waves, ArrowLeftRight, School } from 'lucide-react';
import type { AncResult } from '../../utils/ancApi';

const fmt = (v: number | null | undefined, unit = 'dBFS') => (v === null || v === undefined ? '—' : `${v.toFixed(1)} ${unit}`);

const STATUS: Record<string, { text: string; cls: string }> = {
  active: { text: 'AKTİF', cls: 'bg-emerald-100 text-emerald-800' },
  bypass: { text: 'BYPASS', cls: 'bg-red-100 text-red-700' },
  passive: { text: 'PASİF', cls: 'bg-amber-100 text-amber-800' },
  off: { text: 'KAPALI', cls: 'bg-slate-200 text-slate-700' },
};

function Block({ n, title, icon: Icon, value, sub, tone, badge }: {
  n: number; title: string; icon: typeof Mic; value: string; sub?: string; tone: string; badge?: { text: string; cls: string };
}) {
  return (
    <div className={`flex-1 min-w-[140px] rounded-xl border-2 p-3 ${tone}`}>
      <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
        <span className="w-5 h-5 rounded-full bg-slate-800 text-white flex items-center justify-center text-[11px]">{n}</span>
        <Icon size={15} /> <span className="leading-tight">{title}</span>
      </div>
      <div className="mt-2 text-lg font-extrabold text-slate-900 tabular-nums">{value}</div>
      {sub && <div className="text-[11px] text-slate-500">{sub}</div>}
      {badge && <span className={`inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${badge.cls}`}>{badge.text}</span>}
    </div>
  );
}

export default function ClassroomFlow({ r }: { r: AncResult | null }) {
  const c = r?.chain;
  const st = c ? STATUS[c.status] : undefined;
  const hybrid = r?.mode === 'hybrid';
  const loopMs = c ? c.dsp_delay_ms + c.secondary_path_delay_ms : null;
  return (
    <div className="space-y-2">
      <div className="flex flex-col xl:flex-row items-stretch gap-2">
        <Block n={1} title="Dış Ortam Gürültüsü" icon={Waves} tone="border-slate-200 bg-slate-50" value={fmt(c?.external_noise_db)} sub="Cadde / okul bahçesi ses alanı" />
        <div className="hidden xl:flex items-center text-slate-400"><ArrowRight size={18} /></div>
        <Block n={2} title="Dış Cephe Referans Mikrofonu" icon={Mic} tone="border-blue-200 bg-blue-50" value={fmt(c?.reference_mic_db)} sub="Sesi pencereden önce yakalar" />
        <div className="hidden xl:flex items-center text-slate-400"><ArrowRight size={18} /></div>
        <Block
          n={3} title="DSP / FxNLMS Ters Faz Filtresi" icon={Cpu} tone="border-indigo-200 bg-indigo-50"
          value={fmt(c?.dsp_output_db)} sub={c ? `Gecikme: ${loopMs?.toFixed(2)} ms (DSP ${c.dsp_delay_ms.toFixed(1)} + S(z) ${c.secondary_path_delay_ms.toFixed(2)})` : undefined}
          badge={st}
        />
        <div className="hidden xl:flex items-center text-slate-400"><ArrowRight size={18} /></div>
        <Block n={4} title="Pencere Hoparlör Dizisi" icon={Speaker} tone="border-teal-200 bg-teal-50" value={fmt(c?.speaker_at_ear_db)} sub="180° ters fazlı anti-gürültü" />
        <div className="hidden xl:flex items-center text-slate-400"><ArrowRight size={18} /></div>
        <Block n={5} title="Sınıf İçi (Yıkıcı Girişim)" icon={School} tone="border-emerald-300 bg-emerald-50" value={fmt(c?.ear_cavity_db)} sub={r ? `Toplam azalma: ${r.reduction_db.total_vs_original.toFixed(1)} dB` : undefined} />
        <div className="hidden xl:flex items-center text-slate-400"><ArrowLeftRight size={18} /></div>
        <Block n={6} title="Sınıf İçi Hata Mikrofonu" icon={Volume2} tone="border-rose-200 bg-rose-50" value={fmt(c?.error_mic_db)} sub={hybrid ? 'FxNLMS + IMC geri besleme (hibrit)' : r?.mode === 'feedforward_fxlms' ? 'Yalnızca FxNLMS adaptasyon hatası' : 'Kullanılmıyor'} />
      </div>
      <div className="text-[11px] text-slate-500">
        Sınav sınıfında öğrenciler kulaklık takmaz; pencere çerçevesine kurulu hoparlör ve mikrofon dizisi dış gürültüyü içeri girmeden bastırır. Her değer backend'deki gerçek sinyalin kararlı durum RMS seviyesidir.
      </div>
    </div>
  );
}
