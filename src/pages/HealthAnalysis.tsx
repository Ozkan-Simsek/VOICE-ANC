import { useState, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, BarChart3, BedDouble, BookOpen, Brain, CheckCircle2, ExternalLink, FlaskConical, Grid3x3, HeartHandshake, Scale, Target, Wrench } from 'lucide-react';
import { HEALTH_MATRIX, HEALTH_SCENARIOS, SOURCES, WHO_COMPARISON } from '../data/mockData';
import { useStore } from '../store';
import { useTheme } from '../theme';
import { Badge, Card, Meter, SectionHeader, TONE_TEXT, cx, type Tone } from '../components/ui';

export default function HealthAnalysis() {
  const [id, setId] = useState('hybrid');
  const { lab } = useStore();
  const { chart } = useTheme();
  const sc = HEALTH_SCENARIOS.find((x) => x.id === id)!;
  // yüksek değer iyi (inv) veya kötü olabilir
  const tone = (v: number, inv = false): Tone => {
    const x = inv ? 100 - v : v;
    return x > 66 ? 'danger' : x > 40 ? 'warn' : 'accent';
  };
  const indoorOk = sc.indoorDb <= 35;
  const tick = { fontSize: 11, fill: chart.axis, fontFamily: 'JetBrains Mono, monospace' };

  return (
    <div className="space-y-5">
      {lab && (
        <div className="card flex gap-3 border-accent/35 bg-accent-soft p-4 text-sm leading-relaxed text-accent-ink">
          <FlaskConical size={18} className="mt-0.5 shrink-0" aria-hidden />
          <div>
            <b>ANC Laboratuvarı'ndan gerçek ölçüm</b> ({lab.label}, {lab.mode === 'hybrid' ? 'hibrit' : 'feedforward'}): pasif yalıtım <span className="num font-semibold">−{lab.passiveDb.toFixed(1)} dB</span>, aktif ANC katkısı <span className="num font-semibold">−{lab.ancOnlyDb.toFixed(1)} dB</span>
            {' '}(80–400 Hz: <span className="num">−{lab.lowBandDb.toFixed(1)} dB</span>, 1–4 kHz: <span className="num">{lab.highBandDb >= 0 ? '−' : '+'}{Math.abs(lab.highBandDb).toFixed(1)} dB</span>), toplam <span className="num font-semibold">−{lab.totalDb.toFixed(1)} dB</span>.
            <span className="mt-1 block text-xs opacity-90">Aşağıdaki senaryo değerleri literatür ve fizik modelinden türetilmiş gösterim amaçlı tahminlerdir.</span>
          </div>
        </div>
      )}

      <Card className="p-4 sm:p-5">
        <SectionHeader
          icon={BarChart3} eyebrow="Karşılaştırma" title="DSÖ Sınırları vs. Türkiye Saha Ölçümleri"
          description="Kayseri çalışması: %41 baş ağrısı, %24 stres bildirimi."
          actions={
            <div className="flex flex-wrap gap-1.5 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 font-semibold text-ink-2"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: chart.cobalt }} /> Alt değer</span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 font-semibold text-ink-2"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: chart.accent }} /> Üst değer</span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 font-semibold text-ink-2"><i className="h-0 w-3 border-t-2 border-dashed" style={{ borderColor: chart.danger }} /> DSÖ 35 dB</span>
            </div>
          }
        />
        <div className="mt-4 h-80 w-full">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart data={WHO_COMPARISON} layout="vertical" margin={{ left: 0, right: 16, top: 4, bottom: 0 }} barGap={3} barCategoryGap="28%">
              <CartesianGrid strokeDasharray="2 4" stroke={chart.grid} horizontal={false} />
              <XAxis type="number" domain={[0, 80]} unit=" dB" tick={tick} stroke={chart.axisLine} />
              <YAxis type="category" dataKey="name" width={168} tick={{ fontSize: 12, fill: chart.axis, fontFamily: 'Plus Jakarta Sans, Inter, sans-serif', fontWeight: 600 }} stroke={chart.axisLine} />
              <Tooltip {...chart.tooltip} formatter={(v, n) => [`${v} dB`, n]} />
              <ReferenceLine x={35} stroke={chart.danger} strokeDasharray="4 4" strokeWidth={1.5} />
              <Bar dataKey="alt" name="Alt değer" fill={chart.cobalt} radius={[0, 5, 5, 0]} />
              <Bar dataKey="ust" name="Üst değer" fill={chart.accent} radius={[0, 5, 5, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card className="p-4 sm:p-5">
        <SectionHeader icon={Scale} eyebrow="Senaryo Analizi" title="İnteraktif Senaryo Karşılaştırıcısı" />
        <div className="mt-4 grid gap-3 md:grid-cols-3" role="radiogroup" aria-label="Senaryo">
          {HEALTH_SCENARIOS.map((x, i) => {
            const on = id === x.id;
            return (
              <button key={x.id} role="radio" aria-checked={on} onClick={() => setId(x.id)}
                className={cx('flex flex-col gap-1.5 rounded-xl border p-4 text-left transition', on ? 'border-cobalt bg-cobalt-soft ring-1 ring-cobalt' : 'border-line bg-card hover:bg-sunken')}>
                <span className="flex items-center justify-between gap-2">
                  <span className="num text-[10px] font-semibold text-ink-3">SENARYO 0{i + 1}</span>
                  <span className={cx('h-4 w-4 rounded-full border-2', on ? 'border-[5px] border-cobalt' : 'border-line-strong')} aria-hidden />
                </span>
                <span className={cx('text-sm font-semibold leading-snug', on ? 'text-cobalt-ink' : 'text-ink')}>{x.title}</span>
                <span className="text-xs leading-relaxed text-ink-3">{x.desc}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric icon={Target} label="Tahmini iç mekân" value={`${sc.indoorDb}`} unit="dB" tone={indoorOk ? 'accent' : 'danger'}
            foot={<Badge tone={indoorOk ? 'ok' : 'danger'} icon={indoorOk ? CheckCircle2 : AlertTriangle}>{indoorOk ? 'DSÖ Uygun · ≤35 dB' : 'Hedef ≤35 dB aşıldı'}</Badge>} />
          <Metric icon={CheckCircle2} label="DSÖ uyumluluk" value={`%${sc.compliance}`} tone={tone(sc.compliance, true)} foot={<Meter value={sc.compliance} tone={tone(sc.compliance, true)} />} />
          <Metric icon={BedDouble} label="Uyku / deliryum riski" value={`${sc.sleepRisk}`} unit={`/100 · ${sc.riskLabel}`} tone={tone(sc.sleepRisk)} foot={<Meter value={sc.sleepRisk} tone={tone(sc.sleepRisk)} />} />
          <Metric icon={Brain} label="Öğrenci odaklanma" value={`${sc.focus}`} unit="/100" tone={tone(sc.focus, true)} foot={<Meter value={sc.focus} tone={tone(sc.focus, true)} />} />
        </div>
        <p className="mt-3 text-xs text-ink-3">Değerler literatür ve ANC fizik modelinden türetilmiş gösterim amaçlı tahminlerdir; saha doğrulaması gerektirir.</p>
      </Card>

      <Card className="p-4 sm:p-5">
        <SectionHeader icon={Grid3x3} eyebrow="Değerlendirme" title="Yarar–Zarar ve Mühendislik Çözüm Matrisi" />
        {/* Masaüstü: zebra tablo */}
        <div className="mt-4 hidden overflow-hidden rounded-xl border border-line lg:block">
          <table className="data-table table-fixed">
            <colgroup><col className="w-[18%]" /><col /><col /><col /></colgroup>
            <thead><tr>
              <th scope="col">Boyut</th>
              <th scope="col"><span className="inline-flex items-center gap-1.5"><HeartHandshake size={13} className="text-accent" /> Sağlık Yararı</span></th>
              <th scope="col"><span className="inline-flex items-center gap-1.5"><AlertTriangle size={13} className="text-danger" /> ANC Riski / Zararı</span></th>
              <th scope="col"><span className="inline-flex items-center gap-1.5"><Wrench size={13} className="text-cobalt" /> SESKOR Önlemi</span></th>
            </tr></thead>
            <tbody>
              {HEALTH_MATRIX.map((r) => (
                <tr key={r.dim}>
                  <th scope="row" className="px-4 py-3.5 text-left align-top text-sm font-semibold leading-snug text-ink">{r.dim}</th>
                  <td>{r.benefit}</td>
                  <td>{r.risk}</td>
                  <td>{r.measure}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* Mobil / tablet: kartlar */}
        <div className="mt-4 space-y-3 lg:hidden">
          {HEALTH_MATRIX.map((r) => (
            <div key={r.dim} className="overflow-hidden rounded-xl border border-line">
              <div className="border-b border-line bg-sunken px-4 py-2.5 text-sm font-bold text-ink">{r.dim}</div>
              <dl className="divide-y divide-line text-sm">
                {([
                  ['Sağlık Yararı', r.benefit, HeartHandshake, 'accent'],
                  ['ANC Riski / Zararı', r.risk, AlertTriangle, 'danger'],
                  ['SESKOR Önlemi', r.measure, Wrench, 'cobalt'],
                ] as const).map(([k, v, I, t]) => (
                  <div key={k} className="px-4 py-3">
                    <dt className={cx('mb-1 inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide uppercase', TONE_TEXT[t])}><I size={13} aria-hidden /> {k}</dt>
                    <dd className="leading-relaxed text-ink-2">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-4 sm:p-5">
        <SectionHeader icon={BookOpen} eyebrow="Referanslar" title="Bilimsel Kaynakça" />
        <ol className="mt-4 grid gap-2 md:grid-cols-2">
          {SOURCES.map((x, i) => (
            <li key={x.title} className="flex gap-3 rounded-xl border border-line p-3.5">
              <span className="num mt-0.5 text-xs font-semibold text-ink-3">[{i + 1}]</span>
              <div className="min-w-0">
                {x.url ? (
                  <a href={x.url} target="_blank" rel="noreferrer" className="inline-flex items-start gap-1 text-sm font-semibold leading-snug text-cobalt-ink underline decoration-cobalt/40 underline-offset-2 hover:decoration-cobalt">
                    {x.title}<ExternalLink size={12} className="mt-1 shrink-0" aria-label="(yeni sekme)" />
                  </a>
                ) : <span className="text-sm font-semibold leading-snug text-ink">{x.title}</span>}
                <div className="mt-1 text-xs leading-relaxed text-ink-3">{x.note}</div>
              </div>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}

function Metric({ icon: Icon, label, value, unit, tone, foot }: { icon: typeof Target; label: string; value: string; unit?: string; tone: Tone; foot: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-sunken p-4">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-3"><Icon size={14} aria-hidden /> {label}</div>
      <div className={cx('num flex items-baseline gap-1.5 text-[32px] font-semibold leading-none', TONE_TEXT[tone])}>
        {value}{unit && <span className="text-sm font-medium text-ink-3">{unit}</span>}
      </div>
      <div className="mt-auto">{foot}</div>
    </div>
  );
}
