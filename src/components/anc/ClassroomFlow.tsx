import { ArrowRight, Mic, Cpu, Speaker, Volume2, Waves, School } from 'lucide-react';
import type { AncResult } from '../../utils/ancApi';
import { Badge, cx, type Tone } from '../ui';

const fmt = (v: number | null | undefined) => (v === null || v === undefined ? '—' : v.toFixed(1));

const STATUS: Record<string, { text: string; tone: Tone }> = {
  active: { text: 'AKTİF', tone: 'accent' },
  bypass: { text: 'BYPASS', tone: 'danger' },
  passive: { text: 'PASİF', tone: 'warn' },
  off: { text: 'KAPALI', tone: 'neutral' },
};

function Block({ n, title, icon: Icon, value, sub, tone, badge, last }: {
  n: number; title: string; icon: typeof Mic; value: string; sub?: string; tone: Tone; badge?: { text: string; tone: Tone }; last?: boolean;
}) {
  const color = tone === 'neutral' ? 'var(--c-ink-3)' : `var(--c-${tone})`;
  return (
    <div className="relative flex min-w-0 flex-col rounded-xl border border-line bg-card p-3.5">
      <span className="absolute inset-x-3 top-0 h-[3px] rounded-b-full" style={{ background: color }} aria-hidden />
      <div className="flex items-center gap-2 text-xs font-semibold text-ink-2">
        <span className="num flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-sunken text-[10px] text-ink-2 border border-line">{n}</span>
        <Icon size={15} style={{ color }} aria-hidden className="shrink-0" />
        <span className="truncate leading-tight">{title}</span>
      </div>
      <div className="num mt-3 flex items-baseline gap-1 text-xl font-semibold text-ink">
        {value}<span className="text-xs font-medium text-ink-3">{value === '—' ? '' : 'dBFS'}</span>
      </div>
      {sub && <div className="mt-1 text-[11.5px] leading-snug text-ink-3">{sub}</div>}
      {badge && <div className="mt-2"><Badge tone={badge.tone}>{badge.text}</Badge></div>}
      {!last && <ArrowRight size={14} aria-hidden className="absolute top-1/2 -right-[13px] z-10 hidden -translate-y-1/2 rounded-full bg-canvas text-ink-3 2xl:block" />}
    </div>
  );
}

export default function ClassroomFlow({ r }: { r: AncResult | null }) {
  const c = r?.chain;
  const st = c ? STATUS[c.status] : undefined;
  const hybrid = r?.mode === 'hybrid';
  const loopMs = c ? c.dsp_delay_ms + c.secondary_path_delay_ms : null;
  return (
    <div className="space-y-3">
      <div className={cx('grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6')}>
        <Block n={1} title="Dış Ortam Gürültüsü" icon={Waves} tone="neutral" value={fmt(c?.external_noise_db)} sub="Cadde / okul bahçesi ses alanı" />
        <Block n={2} title="Dış Cephe Referans Mik." icon={Mic} tone="cobalt" value={fmt(c?.reference_mic_db)} sub="Sesi pencereden önce yakalar" />
        <Block
          n={3} title="DSP / FxNLMS Filtresi" icon={Cpu} tone="cobalt"
          value={fmt(c?.dsp_output_db)} sub={c ? `Gecikme ${loopMs?.toFixed(2)} ms (DSP ${c.dsp_delay_ms.toFixed(1)} + S(z) ${c.secondary_path_delay_ms.toFixed(2)})` : undefined}
          badge={st}
        />
        <Block n={4} title="Pencere Hoparlör Dizisi" icon={Speaker} tone="accent" value={fmt(c?.speaker_at_ear_db)} sub="180° ters fazlı anti-gürültü" />
        <Block n={5} title="Sınıf İçi (Yıkıcı Girişim)" icon={School} tone="accent" value={fmt(c?.ear_cavity_db)} sub={r ? `Toplam azalma ${r.reduction_db.total_vs_original.toFixed(1)} dB` : undefined} />
        <Block n={6} title="Sınıf İçi Hata Mikrofonu" icon={Volume2} tone="warn" last value={fmt(c?.error_mic_db)} sub={hybrid ? 'FxNLMS + IMC geri besleme (hibrit)' : r?.mode === 'feedforward_fxlms' ? 'Yalnızca FxNLMS adaptasyon hatası' : 'Kullanılmıyor'} />
      </div>
      <p className="text-xs leading-relaxed text-ink-3">
        Sınav sınıfında öğrenciler kulaklık takmaz; pencere çerçevesine kurulu hoparlör ve mikrofon dizisi dış gürültüyü içeri girmeden bastırır. Her değer backend'deki gerçek sinyalin kararlı durum RMS seviyesidir.
      </p>
    </div>
  );
}
