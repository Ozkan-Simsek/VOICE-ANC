import type { CSSProperties, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export type Tone = 'accent' | 'cobalt' | 'warn' | 'danger' | 'ok' | 'neutral';

const SOFT: Record<Tone, string> = {
  accent: 'bg-accent-soft text-accent-ink border-accent/30',
  cobalt: 'bg-cobalt-soft text-cobalt-ink border-cobalt/30',
  warn: 'bg-warn-soft text-warn-ink border-warn/35',
  danger: 'bg-danger-soft text-danger-ink border-danger/35',
  ok: 'bg-ok-soft text-ok-ink border-ok/30',
  neutral: 'bg-sunken text-ink-2 border-line',
};
const SOLID: Record<Tone, string> = {
  accent: 'bg-accent text-on-accent border-transparent',
  cobalt: 'bg-cobalt text-on-cobalt border-transparent',
  warn: 'bg-warn text-on-warn border-transparent',
  danger: 'bg-danger text-on-danger border-transparent',
  ok: 'bg-ok text-white border-transparent dark:text-[#052E16]',
  neutral: 'bg-ink text-canvas border-transparent',
};
export const TONE_TEXT: Record<Tone, string> = {
  accent: 'text-accent', cobalt: 'text-cobalt', warn: 'text-warn', danger: 'text-danger', ok: 'text-ok', neutral: 'text-ink',
};
export const TONE_INK: Record<Tone, string> = {
  accent: 'text-accent-ink', cobalt: 'text-cobalt-ink', warn: 'text-warn-ink', danger: 'text-danger-ink', ok: 'text-ok-ink', neutral: 'text-ink-2',
};
export const TONE_SOFT_BG = SOFT;
export const TONE_VAR: Record<Tone, string> = {
  accent: 'var(--c-accent)', cobalt: 'var(--c-cobalt)', warn: 'var(--c-warn)', danger: 'var(--c-danger)', ok: 'var(--c-ok)', neutral: 'var(--c-ink-3)',
};

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

export function Card({ className, children, style, id }: { className?: string; children: ReactNode; style?: CSSProperties; id?: string }) {
  return <section id={id} style={style} className={cx('card min-w-0', className)}>{children}</section>;
}

export function SectionHeader({ icon: Icon, eyebrow, title, description, actions, className }: {
  icon?: LucideIcon; eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string;
}) {
  return (
    <div className={cx('flex flex-wrap items-start justify-between gap-3', className)}>
      <div className="flex items-start gap-3 min-w-0">
        {Icon && (
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-line bg-sunken text-ink-2">
            <Icon size={18} strokeWidth={2} aria-hidden />
          </span>
        )}
        <div className="min-w-0">
          {eyebrow && <div className="eyebrow mb-0.5">{eyebrow}</div>}
          <h2 className="text-[15px] font-bold leading-snug text-ink">{title}</h2>
          {description && <p className="mt-0.5 text-[13px] leading-relaxed text-ink-3">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Badge({ tone = 'neutral', icon: Icon, children, solid, className, title }: {
  tone?: Tone; icon?: LucideIcon; children: ReactNode; solid?: boolean; className?: string; title?: string;
}) {
  return (
    <span title={title} className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold leading-none', solid ? SOLID[tone] : SOFT[tone], className)}>
      {Icon && <Icon size={13} strokeWidth={2.4} aria-hidden className="shrink-0" />}
      {children}
    </span>
  );
}

export function Led({ tone, live }: { tone: Tone; live?: boolean }) {
  return (
    <span aria-hidden className={cx('inline-block h-2 w-2 shrink-0 rounded-full', live && 'led-live')}
      style={{ background: TONE_VAR[tone], boxShadow: `0 0 0 3px color-mix(in srgb, ${TONE_VAR[tone]} 22%, transparent)` }} />
  );
}

export function Switch({ checked, onChange, label, description, tone = 'accent', disabled, compact }: {
  checked: boolean; onChange: (v: boolean) => void; label: ReactNode; description?: ReactNode; tone?: Tone; disabled?: boolean; compact?: boolean;
}) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx('group flex w-full min-h-[44px] items-center justify-between gap-3 rounded-xl text-left transition disabled:opacity-50', compact ? 'px-0' : 'px-3 py-2 hover:bg-sunken')}
    >
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-ink">{label}</span>
        {description && <span className="block text-xs leading-snug text-ink-3">{description}</span>}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <span className={cx('num text-[11px] font-semibold', checked ? TONE_INK[tone] : 'text-ink-3')}>{checked ? 'AÇIK' : 'KAPALI'}</span>
        <span
          className="relative h-6 w-11 rounded-full border transition-colors"
          style={{ background: checked ? TONE_VAR[tone] : 'var(--c-line-strong)', borderColor: checked ? TONE_VAR[tone] : 'var(--c-line-strong)' }}
        >
          <span className={cx('absolute top-[1px] left-[1px] h-5 w-5 rounded-full bg-white shadow transition-transform', checked && 'translate-x-5')} />
        </span>
      </span>
    </button>
  );
}

export function RangeSlider({ id, label, value, min, max, step, unit, onChange, note, tone = 'cobalt', display, warn }: {
  id: string; label: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (v: number) => void;
  note?: ReactNode; tone?: Tone; display?: string; warn?: boolean;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  const fill = warn ? 'var(--c-warn)' : TONE_VAR[tone];
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-semibold text-ink">{label}</label>
        <output htmlFor={id} className={cx('num rounded-md border px-2 py-0.5 text-xs font-semibold', warn ? SOFT.warn : 'border-line bg-sunken text-ink')}>
          {display ?? value}{unit}
        </output>
      </div>
      <input
        id={id} type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="range" style={{ '--pct': `${pct}%`, '--fill': fill } as CSSProperties}
      />
      <div className="num flex justify-between text-[10px] text-ink-3"><span>{min}{unit}</span><span>{max}{unit}</span></div>
      {note && <p className="text-xs leading-snug text-ink-3">{note}</p>}
    </div>
  );
}

export function Meter({ value, tone }: { value: number; tone: Tone }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-line" role="presentation">
      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: TONE_VAR[tone] }} />
    </div>
  );
}

/** Koyu "ölçüm cihazı" çerçevesi: osiloskop, FFT ve spektrum grafikleri için. */
export function Instrument({ title, meta, legend, children, className, status }: {
  title: ReactNode; meta?: ReactNode; legend?: { label: string; color: string; dashed?: boolean }[]; children: ReactNode; className?: string; status?: ReactNode;
}) {
  return (
    <div className={cx('overflow-hidden rounded-2xl border border-inst-line bg-inst text-inst-ink shadow-[0_10px_30px_-18px_rgba(2,6,23,.6)]', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-inst-line bg-inst-2 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex gap-1" aria-hidden>
            <span className="h-2 w-2 rounded-full bg-[#2DD4BF] led-live" />
          </span>
          <span className="truncate text-[13px] font-semibold tracking-wide">{title}</span>
        </div>
        <div className="num flex items-center gap-3 text-[11px] text-inst-mute">{status}{meta}</div>
      </div>
      {legend && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 px-4 pt-3 text-xs text-inst-mute">
          {legend.map((l) => (
            <span key={l.label} className="inline-flex items-center gap-1.5">
              <svg width="18" height="6" aria-hidden><line x1="0" y1="3" x2="18" y2="3" stroke={l.color} strokeWidth="2.5" strokeDasharray={l.dashed ? '4 3' : undefined} /></svg>
              <span className="text-inst-ink">{l.label}</span>
            </span>
          ))}
        </div>
      )}
      <div className="p-3">{children}</div>
    </div>
  );
}

export function Stat({ label, value, unit, sub, tone = 'neutral', icon: Icon, badge, size = 'md' }: {
  label: ReactNode; value: ReactNode; unit?: string; sub?: ReactNode; tone?: Tone; icon?: LucideIcon; badge?: ReactNode; size?: 'md' | 'lg';
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-ink-3">
          {Icon && <Icon size={14} aria-hidden className="shrink-0" />}
          <span className="truncate">{label}</span>
        </span>
        {badge}
      </div>
      <div className={cx('num flex items-baseline gap-1 font-semibold leading-none', TONE_TEXT[tone], size === 'lg' ? 'text-[30px]' : 'text-2xl')}>
        <span className="truncate">{value}</span>
        {unit && <span className="text-sm font-medium text-ink-3">{unit}</span>}
      </div>
      {sub && <div className="text-xs leading-snug text-ink-3">{sub}</div>}
    </div>
  );
}

/** −12.4 dB / +3.1 dB biçimi (azalma pozitif değer → eksi işaretiyle gösterilir). */
export function fmtReduction(v: number, digits = 1) {
  return `${v >= 0 ? '−' : '+'}${Math.abs(v).toFixed(digits)}`;
}
