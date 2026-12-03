import { AlertTriangle, CheckCircle2, Gauge, Hospital, Landmark, MapPin, Mic, MicOff, ShieldAlert, ShieldCheck, Siren, Target, Volume2, School } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import AnkaraSensorMap, { dbTone } from '../components/AnkaraSensorMap';
import { Badge, Card, Led, SectionHeader, Switch, TONE_SOFT_BG, TONE_TEXT, cx, type Tone } from '../components/ui';
import { AUTHORITIES, SENSORS, WHO_INDOOR_LIMIT_DB, sensorById } from '../data/mockData';
import { useStore } from '../store';
import { useTheme } from '../theme';

const ENVELOPE_PASSIVE_DB = 15; // kapalı çift cam / sınıf cephesi temel pasif yalıtımı

interface Kpi {
  icon: typeof Gauge; label: string; value: string; unit?: string; sub: string; tone: Tone; badge: { text: string; tone: Tone; icon: typeof Gauge };
}

export default function Dashboard() {
  const s = useStore();
  const { chart } = useTheme();
  const sensor = sensorById(s.selectedId);
  const avg = SENSORS.reduce((a, x) => a + (s.levels[x.id] ?? x.base), 0) / SENSORS.length;
  const level = s.levels[sensor.id] ?? sensor.base;
  const passive = ENVELOPE_PASSIVE_DB;
  const indoorOf = (db: number) => Math.max(20, db - passive - s.ancSavingDb);
  const indoor = indoorOf(level);
  const compliant = SENSORS.filter((x) => indoorOf(s.levels[x.id] ?? x.base) <= WHO_INDOOR_LIMIT_DB).length;
  const micOn = s.micMode !== 'off';
  const indoorOk = indoor <= sensor.limit;
  const lvlTone = dbTone(level);

  const kpis: Kpi[] = [
    {
      icon: Gauge, label: 'Anlık Ortalama Ortam Gürültüsü', value: avg.toFixed(1), unit: 'dB', sub: '4 sensör ortalaması · 1 sn örnekleme', tone: 'cobalt',
      badge: avg < 62 ? { text: 'Düşük', tone: 'ok', icon: CheckCircle2 } : avg < 80 ? { text: 'Orta', tone: 'warn', icon: AlertTriangle } : { text: 'Yüksek', tone: 'danger', icon: AlertTriangle },
    },
    {
      icon: Volume2, label: 'Aktif Pencere ANC Kazanımı',
      value: s.sirenActive ? '0.0' : s.lab ? `−${s.ancSavingDb.toFixed(1)}` : '—', unit: s.sirenActive || s.lab ? 'dB' : undefined,
      sub: s.sirenActive ? 'Siren güvenlik kilidi aktif' : s.lab ? `%${Math.round(s.ancSavingPct)} genlik · ${s.lab.label} (${s.lab.mode === 'hybrid' ? 'hibrit' : 'feedforward'})` : "ANC Laboratuvarı'nda çalıştırın",
      tone: s.sirenActive ? 'danger' : 'accent',
      badge: s.sirenActive ? { text: 'BYPASS', tone: 'danger', icon: ShieldAlert } : s.lab ? { text: 'Ölçüldü', tone: 'accent', icon: ShieldCheck } : { text: 'Ölçülmedi', tone: 'neutral', icon: AlertTriangle },
    },
    {
      icon: Target, label: 'DSÖ 35 dB İç Mekân Hedefi', value: `${compliant}/${SENSORS.length}`, unit: 'bölge',
      sub: `Seçili bölge tahmini: ${indoor.toFixed(1)} dB`, tone: compliant === SENSORS.length ? 'ok' : compliant === 0 ? 'danger' : 'warn',
      badge: compliant === SENSORS.length ? { text: 'DSÖ Uygun', tone: 'ok', icon: CheckCircle2 } : compliant === 0 ? { text: 'Sınır Aşımı', tone: 'danger', icon: AlertTriangle } : { text: 'Kısmi', tone: 'warn', icon: AlertTriangle },
    },
    {
      icon: Siren, label: 'Acil Durum Siren Bypass', value: s.sirenActive ? 'AKTİF' : 'Pasif',
      sub: s.sirenActive ? 'ANC şeffaf modda (bypass)' : 'ANC normal çalışıyor', tone: s.sirenActive ? 'danger' : 'neutral',
      badge: s.sirenActive ? { text: 'Şeffaf Mod', tone: 'danger', icon: ShieldAlert } : { text: 'Hazır', tone: 'accent', icon: ShieldCheck },
    },
  ];

  return (
    <div className="space-y-5">
      {/* KPI kartları */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-4">
        {kpis.map((k) => (
          <Card key={k.label} className="relative overflow-hidden p-5">
            <div className="flex items-start justify-between gap-3">
              <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border', TONE_SOFT_BG[k.tone])}><k.icon size={20} aria-hidden /></span>
              <Badge tone={k.badge.tone} icon={k.badge.icon}>{k.badge.text}</Badge>
            </div>
            <div className="mt-4 text-[13px] font-semibold text-ink-2">{k.label}</div>
            <div className={cx('num mt-1.5 flex items-baseline gap-1.5 text-[32px] font-semibold leading-none', TONE_TEXT[k.tone])}>
              {k.value}{k.unit && <span className="text-sm font-medium text-ink-3">{k.unit}</span>}
            </div>
            <div className="mt-2 truncate text-xs text-ink-3" title={k.sub}>{k.sub}</div>
          </Card>
        ))}
      </div>

      {/* Canlı mikrofon AI kontrol çubuğu */}
      <Card className="flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3 sm:px-5">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border', micOn ? TONE_SOFT_BG.accent : TONE_SOFT_BG.neutral)}>
            {micOn ? <Mic size={18} aria-hidden /> : <MicOff size={18} aria-hidden />}
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-ink">Canlı Mikrofon &amp; AI · MediaPipe YAMNet</div>
            <div className="text-xs text-ink-3">{micOn ? 'Seçili sensöre canlı mikrofon seviyesi yansıtılıyor.' : 'Kapalı: gerçekçi simülasyon akıyor.'}</div>
          </div>
        </div>
        {micOn && (
          <div className="flex items-center gap-4 rounded-xl border border-line bg-sunken px-3 py-2">
            <Led tone="accent" live />
            {s.micFrame ? (
              <>
                <span className="num text-lg font-semibold text-ink">{s.micFrame.db.toFixed(0)}<span className="ml-1 text-xs text-ink-3">dB</span></span>
                <span className="h-5 w-px bg-line" aria-hidden />
                <span className="text-sm text-ink-2"><b className="text-ink">{s.micFrame.label}</b>{s.micFrame.labelScore > 0 && <span className="num ml-1.5 text-xs text-ink-3">%{Math.round(s.micFrame.labelScore * 100)}</span>}</span>
              </>
            ) : <span className="text-sm text-ink-3">Mikrofon açılıyor…</span>}
          </div>
        )}
        <div className="w-full sm:w-auto sm:min-w-[260px]">
          <Switch compact checked={micOn} onChange={(v) => (v ? s.startMic() : s.stopMic())} label="Mikrofonu Aç" description="Tarayıcı mikrofon izni gerekir" tone="accent" />
        </div>
      </Card>

      {/* Harita + seçili sensör */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
        <Card className="flex flex-col p-4 sm:p-5">
          <SectionHeader
            icon={MapPin} eyebrow="Canlı Sensör Ağı" title="Ankara Hassas Bölge Sensör Haritası"
            actions={
              <div className="flex flex-wrap gap-1.5 text-xs" aria-label="Lejant">
                <Badge tone="ok"><span className="num">&lt;62 dB</span> Düşük</Badge>
                <Badge tone="warn"><span className="num">62–80</span> Orta</Badge>
                <Badge tone="danger"><span className="num">&gt;80 dB</span> Yüksek</Badge>
              </div>
            }
          />
          <div className="relative z-0 mt-4 h-[420px] overflow-hidden rounded-xl border border-line xl:h-[580px]">
            <AnkaraSensorMap levels={s.levels} selectedId={s.selectedId} onSelect={s.setSelectedId} />
          </div>
        </Card>

        <Card className="flex flex-col">
          <div className="border-b border-line p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={sensor.type === 'Hastane' ? 'danger' : 'cobalt'} icon={sensor.type === 'Hastane' ? Hospital : School}>{sensor.type}</Badge>
              <span className="num text-xs text-ink-3">{sensor.id} · DSÖ iç sınır {sensor.limit} dB</span>
            </div>
            <h2 className="mt-2 text-base font-bold leading-snug text-ink">{sensor.name}</h2>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-line bg-sunken p-3">
                <div className="text-xs font-semibold text-ink-3">Dış seviye</div>
                <div className={cx('num mt-1 text-[30px] font-semibold leading-none', TONE_TEXT[lvlTone])}>{level.toFixed(1)}<span className="ml-1 text-sm text-ink-3">dB</span></div>
              </div>
              <div className={cx('rounded-xl border p-3', indoorOk ? 'border-ok/30 bg-ok-soft' : 'border-danger/35 bg-danger-soft')}>
                <div className="text-xs font-semibold text-ink-3">Tahmini sınıf içi</div>
                <div className={cx('num mt-1 text-[30px] font-semibold leading-none', indoorOk ? 'text-ok-ink' : 'text-danger-ink')}>{indoor.toFixed(1)}<span className="ml-1 text-sm text-ink-3">dB</span></div>
                <div className={cx('mt-1.5 inline-flex items-center gap-1 text-xs font-semibold', indoorOk ? 'text-ok-ink' : 'text-danger-ink')}>
                  {indoorOk ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}{indoorOk ? 'DSÖ Uygun' : 'Sınır aşımı'}
                </div>
              </div>
            </div>
          </div>
          <div className="space-y-4 p-4 sm:p-5">
            <div>
              <div className="mb-2 flex items-center justify-between"><span className="eyebrow">Son 60 sn</span><span className="num text-[11px] text-ink-3">— 85 dB eşik</span></div>
              <div className="h-40">
                <ResponsiveContainer>
                  <LineChart data={s.history[sensor.id] ?? []} margin={{ left: -8, right: 4, top: 4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="2 4" stroke={chart.grid} vertical={false} />
                    <XAxis dataKey="t" tick={{ fontSize: 10, fill: chart.axis, fontFamily: 'JetBrains Mono, monospace' }} stroke={chart.axisLine} interval="preserveEnd" minTickGap={48} />
                    <YAxis domain={[40, 115]} tick={{ fontSize: 10, fill: chart.axis, fontFamily: 'JetBrains Mono, monospace' }} stroke={chart.axisLine} width={34} />
                    <Tooltip {...chart.tooltip} formatter={(v) => [`${Number(v).toFixed(1)} dB`, 'Seviye']} />
                    <ReferenceLine y={85} stroke={chart.danger} strokeDasharray="4 4" />
                    <Line type="monotone" dataKey="db" stroke={chart.cobalt} strokeWidth={2.25} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className={cx('flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium', s.sirenActive ? TONE_SOFT_BG.danger : s.lab ? TONE_SOFT_BG.accent : TONE_SOFT_BG.neutral)}>
              {s.sirenActive ? <ShieldAlert size={16} aria-hidden /> : <ShieldCheck size={16} aria-hidden />}
              <span>ANC: {s.sirenActive ? 'BYPASS (siren algılandı)' : s.lab ? <>Ölçülen kazanım <span className="num font-semibold">−{s.ancSavingDb.toFixed(1)} dB</span></> : 'laboratuvar ölçümü yok'}</span>
            </div>
            <div>
              <div className="eyebrow mb-2">Sensör seç</div>
              <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Sensör seçimi">
                {SENSORS.map((x) => {
                  const on = x.id === s.selectedId;
                  const v = s.levels[x.id] ?? x.base;
                  return (
                    <button key={x.id} role="radio" aria-checked={on} onClick={() => s.setSelectedId(x.id)}
                      className={cx('flex min-h-[44px] items-center justify-between gap-2 rounded-lg border px-2.5 text-left text-xs transition', on ? 'border-accent bg-accent-soft ring-1 ring-accent' : 'border-line hover:bg-sunken')}>
                      <span className="min-w-0 truncate font-semibold text-ink">{x.name.split(' ').slice(0, 2).join(' ')}</span>
                      <span className={cx('num shrink-0 font-semibold', TONE_TEXT[dbTone(v)])}>{v.toFixed(0)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="text-[11.5px] leading-relaxed text-ink-3">Sınıf içi tahmini = dış seviye − çift cam/cephe pasif yalıtımı (<span className="num">{passive} dB</span>) − aktif Pencere ANC kazanımı (<span className="num">{s.ancSavingDb.toFixed(1)} dB</span>).</p>
          </div>
        </Card>
      </div>

      <Card className="p-4 sm:p-5">
        <SectionHeader icon={Landmark} eyebrow="Mevzuat" title="Türkiye'de Gürültü Denetiminden Sorumlu Kamu Kurumları" />
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
          {AUTHORITIES.map((a, i) => (
            <div key={a.name} className="rounded-xl border border-line bg-sunken p-3.5">
              <div className="num text-[10px] font-semibold text-ink-3">0{i + 1}</div>
              <div className="mt-1 text-sm font-semibold leading-snug text-ink">{a.name}</div>
              <div className="mt-1.5 text-xs leading-relaxed text-ink-3">{a.role}</div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
