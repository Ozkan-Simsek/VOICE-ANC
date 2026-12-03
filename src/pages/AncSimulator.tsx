import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Activity, AlertTriangle, AudioLines, AudioWaveform, Building2, Car, CheckCircle2, DoorOpen, Fan, FileAudio, FlaskConical, Gauge,
  Layers, Loader2, Megaphone, Mic, Play, RadioTower, RotateCcw, School, ServerCrash, ShieldAlert, ShieldCheck, Siren, SlidersHorizontal,
  Sparkles, Timer, Upload, Workflow, Zap,
} from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import AbPlayer from '../components/anc/AbPlayer';
import ClassroomFlow from '../components/anc/ClassroomFlow';
import Oscilloscope from '../components/anc/Oscilloscope';
import ExamCarAncScene from '../components/ExamCarAncScene';
import { Badge, Card, Instrument, RangeSlider, SectionHeader, Stat, Switch, cx, fmtReduction, type Tone } from '../components/ui';
import { INSTRUMENT } from '../theme';
import { useStore } from '../store';
import {
  API_BASE, explain, getHealth, getScenarios, processAudio, recordMicWav, simulate,
  type AncMode, type AncParams, type AncResult, type Explanation, type ScenarioId, type ScenarioInfo,
} from '../utils/ancApi';

const MODES: { id: AncMode; label: string; hint: string }[] = [
  { id: 'off', label: 'Kapalı (Açık Pencere)', hint: 'Yalıtım ve ANC yok / kontrolsüz' },
  { id: 'passive', label: 'Yalnızca Pasif (Cam)', hint: 'Sadece çift cam / cephe yalıtımı' },
  { id: 'feedforward_fxlms', label: 'Feedforward FxNLMS', hint: 'Dış mikrofonlu adaptif Pencere ANC' },
  { id: 'hybrid', label: 'Hibrit Pencere ANC', hint: 'Çift cam + FF + sınıf içi hata FB' },
];

const FALLBACK_SCENARIOS: ScenarioInfo[] = [
  { id: 'exam_classroom', name: 'Sınav Sınıfı / Okul Önü', description: 'Cadde uğultusu + bahçe/koridor konuşması + uzak korna.', expectation: '' },
  { id: 'traffic_rumble', name: 'Trafik / Motor Uğultusu', description: '80–320 Hz yoğun yol ve motor uğultusu.', expectation: '' },
  { id: 'cabin_hvac', name: 'Klima / Havalandırma Fanı', description: '110 + 220 Hz harmonikli dış ünite fan sesi.', expectation: '' },
  { id: 'high_freq_horn', name: 'Yüksek Frekanslı Korna', description: '1800–2800 Hz ani korna darbeleri.', expectation: '' },
  { id: 'ambulance_siren', name: 'Ambulans Sireni (Bypass Testi)', description: '650–1500 Hz taramalı siren.', expectation: '' },
  { id: 'mixed_city', name: 'Karışık Şehir Sesi', description: 'Uğultu + orta/yüksek frekanslı şehir sesi.', expectation: '' },
];


const MODE_ICON: Record<AncMode, typeof Activity> = { off: DoorOpen, passive: Layers, feedforward_fxlms: RadioTower, hybrid: ShieldCheck };
const SCENARIO_ICON: Record<string, typeof Activity> = {
  exam_classroom: School, traffic_rumble: Car, cabin_hvac: Fan, high_freq_horn: Megaphone, ambulance_siren: Siren, mixed_city: Building2,
};

type Source = 'scenario' | 'upload' | 'mic';

const DEFAULTS: AncParams = { mode: 'hybrid', filter_length: 64, step_size: 0.08, delay_ms: 0, phase_error_deg: 0, siren_bypass_enabled: true, exam_mode: true };

const SOURCES: { id: Source; label: string; icon: typeof Activity }[] = [
  { id: 'scenario', label: 'Senaryo', icon: Play },
  { id: 'upload', label: '.wav Yükle', icon: FileAudio },
  { id: 'mic', label: 'Mikrofon', icon: Mic },
];

const axisTick = { fontSize: 11, fill: INSTRUMENT.axis, fontFamily: 'JetBrains Mono, ui-monospace, monospace' };
const dbFmt = (v: unknown) => (v == null || Number.isNaN(Number(v)) ? '—' : `${Number(v).toFixed(1)} dB`);

function GroupLabel({ n, icon: Icon, children }: { n: string; icon: typeof Activity; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="num text-[10px] font-semibold text-ink-3">{n}</span>
      <Icon size={14} className="text-ink-3" aria-hidden />
      <span className="eyebrow text-ink-2">{children}</span>
      <span className="h-px flex-1 bg-line" aria-hidden />
    </div>
  );
}

function BandCard({ title, anc, total, passive }: { title: string; anc: number; total: number; passive: number }) {
  const good = anc >= 10, bad = anc < 0;
  const tone: Tone = good ? 'accent' : bad ? 'danger' : 'neutral';
  return (
    <div className={cx('rounded-xl border p-3.5', good ? 'border-accent/30 bg-accent-soft' : bad ? 'border-danger/35 bg-danger-soft' : 'border-line bg-sunken')}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink-2">{title}</span>
        <Badge tone={tone} icon={good ? CheckCircle2 : bad ? AlertTriangle : Activity}>{good ? 'Güçlü' : bad ? 'Artış' : 'Sınırlı'}</Badge>
      </div>
      <div className={cx('num mt-2 text-2xl font-semibold', good ? 'text-accent-ink' : bad ? 'text-danger-ink' : 'text-ink')}>
        {fmtReduction(anc)}<span className="ml-1 text-sm font-medium text-ink-3">dB</span>
      </div>
      <div className="num mt-1 text-[11px] text-ink-3">ANC katkısı · toplam −{total.toFixed(1)} · pasif −{passive.toFixed(1)}</div>
    </div>
  );
}

export default function AncSimulator() {
  const store = useStore();
  const { setLab, triggerSiren, examMode, setExamMode } = store;
  const [source, setSource] = useState<Source>('scenario');
  const [scenario, setScenario] = useState<ScenarioId>('exam_classroom');
  const [scenarios, setScenarios] = useState<ScenarioInfo[]>(FALLBACK_SCENARIOS);
  const [params, setParams] = useState<AncParams>(() => ({ ...DEFAULTS, exam_mode: examMode }));
  const [file, setFile] = useState<File | null>(null);
  const [recorded, setRecorded] = useState<Blob | null>(null);
  const [recProgress, setRecProgress] = useState<number | null>(null);
  const [result, setResult] = useState<AncResult | null>(null);
  const [explanation, setExplanation] = useState<Explanation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);
  const reqId = useRef(0);

  const set = <K extends keyof AncParams>(k: K, v: AncParams[K]) => setParams((p) => ({ ...p, [k]: v }));

  const checkBackend = useCallback(async () => {
    try {
      const h = await getHealth();
      setOnline(h.status === 'ok' && h.dsp_engine_ready);
      getScenarios().then(setScenarios).catch(() => undefined);
    } catch {
      setOnline(false);
    }
  }, []);

  useEffect(() => { void checkBackend(); }, [checkBackend]);

  const input = source === 'upload' ? file : source === 'mic' ? recorded : 'scenario';

  const run = useCallback(async () => {
    if (!input) return;
    const id = ++reqId.current;
    setLoading(true);
    setError(null);
    try {
      let r: AncResult;
      if (source === 'scenario') r = await simulate(scenario, params);
      else if (source === 'upload' && file) r = await processAudio(file, file.name, params);
      else if (source === 'mic' && recorded) r = await processAudio(recorded, 'mikrofon.wav', params);
      else return;
      if (id !== reqId.current) return;
      setResult(r);
      setOnline(true);
      explain(r.analysis_payload).then((e) => { if (id === reqId.current) setExplanation(e); }).catch(() => { if (id === reqId.current) setExplanation(r.commentary); });
      if (r.mode === 'feedforward_fxlms' || r.mode === 'hybrid') {
        setLab({
          label: r.scenario ?? 'Kullanıcı sesi', mode: r.mode, ancOnlyDb: r.reduction_db.anc_only_vs_passive,
          passiveDb: r.levels_dbfs.original - r.levels_dbfs.passive, totalDb: r.reduction_db.total_vs_original,
          lowBandDb: r.band_reduction_anc_only_db.low_80_400hz_db, highBandDb: r.band_reduction_anc_only_db.high_1000_4000hz_db, at: Date.now(),
        });
      }
      if (r.bypass.bypass_triggered) triggerSiren();
    } catch (e) {
      if (id !== reqId.current) return;
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      if (msg.includes('Failed to fetch') || msg.includes('NetworkError')) setOnline(false);
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [input, source, scenario, params, file, recorded, setLab, triggerSiren]);

  // Parametre / kaynak değişince (kısa gecikmeyle) otomatik yeniden çalıştır
  useEffect(() => {
    if (!input) return;
    const t = window.setTimeout(() => void run(), 350);
    return () => window.clearTimeout(t);
  }, [run, input]);

  const record = async () => {
    setError(null);
    setRecProgress(0);
    try {
      const blob = await recordMicWav(3.5, setRecProgress);
      setRecorded(blob);
      setSource('mic');
    } catch (e) {
      setError(`Mikrofon kaydı başarısız: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setRecProgress(null);
    }
  };

  const spec = useMemo(() => {
    if (!result) return [];
    const s = result.fft_spectrum;
    return s.freq_hz.map((f, i) => ({ f, Orijinal: s.original_db[i], 'Yalnızca Pasif': s.passive_db[i], 'ANC Sonrası': s.anc_db[i] }));
  }, [result]);


  const r = result;
  const sirenBanner = r?.bypass.siren_detected;
  const commentary = r ? (explanation ?? r.commentary) : null;
  const effMuLimited = r && r.params.step_size_effective < params.step_size - 1e-4;

  return (
    <div className="space-y-5">
      {online === false && (
        <div className="card flex flex-wrap items-start gap-3 border-danger/40 bg-danger-soft p-4" role="alert">
          <ServerCrash className="mt-0.5 shrink-0 text-danger" aria-hidden />
          <div className="min-w-0 flex-1 text-sm leading-relaxed text-danger-ink">
            <b>Python ANC backend'ine ulaşılamıyor</b> <span className="num">({API_BASE})</span>. Gerçek FxNLMS işlemi backend'de çalışır: <code>START-ALL.bat</code> ile başlatın veya{' '}
            <code className="rounded bg-card px-1.5 py-0.5 text-ink">cd backend && uvicorn main:app --reload --port 8000</code>.
          </div>
          <button className="btn btn-ghost" onClick={() => void checkBackend()}><RotateCcw size={15} /> Yeniden dene</button>
        </div>
      )}

      {sirenBanner && r && (
        r.bypass.bypass_triggered ? (
          <div className="siren-strip rounded-2xl" role="alert">
            <div className="flex items-start gap-3 px-4 py-3 text-sm leading-snug">
              <span className="siren-dot mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15"><ShieldAlert size={18} aria-hidden /></span>
              <div>
                <span className="mr-2 inline-flex rounded-md bg-white px-1.5 py-0.5 text-[11px] font-extrabold tracking-wider text-[#B91C1C]">BYPASS</span>
                <b>Acil durum sireni algılandı</b> <span className="num">(≈{Math.round(r.bypass.first_detect_ms ?? 0)} ms)</span>: Pencere ANC otomatik bypass. Anti-gürültü çıkışı sıfırlandı; siren maskelenmeden sınıfa ulaşıyor
                <span className="text-white/90"> (sinyalin <span className="num">%{Math.round(r.bypass.bypassed_fraction * 100)}</span>'inde bypass aktifti).</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-3 rounded-2xl border border-warn/40 bg-warn-soft px-4 py-3 text-sm text-warn-ink" role="status">
            <AlertTriangle size={20} className="mt-0.5 shrink-0" aria-hidden />
            {!r.bypass.bypass_enabled ? 'UYARI: Siren algılandı ancak "Acil Durum Siren Bypass" kapalı — ANC acil durum sesini maskeleyebilir.' : 'Siren algılandı; seçili modda aktif ANC olmadığından bypass gerekmedi.'}
          </div>
        )
      )}

      <div className="grid items-start gap-5 xl:grid-cols-[380px_minmax(0,1fr)]">
        {/* ============ SOL: KONTROL PANELİ ============ */}
        <aside className="card min-w-0 xl:sticky xl:top-[84px] xl:max-h-[calc(100vh-100px)] xl:overflow-y-auto" aria-label="ANC kontrol paneli">
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3.5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-ink text-canvas"><SlidersHorizontal size={17} aria-hidden /></span>
              <div>
                <div className="eyebrow">Mühendislik Konsolu</div>
                <div className="text-[15px] font-bold leading-tight text-ink">DSP Kontrol Paneli</div>
              </div>
            </div>
            {loading ? <Badge tone="cobalt" icon={Loader2}><span className="num">FxNLMS…</span></Badge> : r ? <Badge tone="accent" icon={CheckCircle2}>Hazır</Badge> : null}
          </div>

          <div className="space-y-6 p-4">
            {/* 1. Kaynak */}
            <div className="space-y-3">
              <GroupLabel n="01" icon={AudioLines}>Ses Kaynağı</GroupLabel>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-sunken p-1" role="tablist" aria-label="Ses kaynağı">
                {SOURCES.map((x) => (
                  <button
                    key={x.id} role="tab" aria-selected={source === x.id}
                    onClick={() => setSource(x.id)}
                    className={cx('flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition', source === x.id ? 'bg-card text-ink shadow-sm ring-1 ring-line' : 'text-ink-3 hover:text-ink')}
                  >
                    <x.icon size={14} aria-hidden /> {x.label}
                  </button>
                ))}
              </div>

              {source === 'scenario' && (
                <div className="space-y-1.5" role="radiogroup" aria-label="Hazır gerçekçi senaryolar">
                  {scenarios.map((s) => {
                    const on = scenario === s.id;
                    const I = SCENARIO_ICON[s.id] ?? AudioWaveform;
                    return (
                      <button
                        key={s.id} role="radio" aria-checked={on} onClick={() => setScenario(s.id)}
                        className={cx('flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition', on ? 'border-cobalt bg-cobalt-soft ring-1 ring-cobalt' : 'border-line bg-card hover:bg-sunken')}
                      >
                        <I size={17} className={cx('mt-0.5 shrink-0', on ? 'text-cobalt' : 'text-ink-3')} aria-hidden />
                        <span className="min-w-0">
                          <span className={cx('block text-sm font-semibold leading-tight', on ? 'text-cobalt-ink' : 'text-ink')}>{s.name}</span>
                          <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-ink-3">{s.description}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              {source === 'upload' && (
                <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line-strong bg-sunken px-4 py-6 text-center transition hover:border-cobalt focus-within:border-cobalt">
                  <Upload size={22} className="text-cobalt" aria-hidden />
                  <span className="text-sm font-semibold text-ink">{file ? 'Başka bir .wav seç' : '.wav dosyası seçin'}</span>
                  <span className="text-xs text-ink-3">{file ? <><b className="text-ink-2">{file.name}</b> · <span className="num">{(file.size / 1024).toFixed(0)} KB</span></> : "Backend mono 16 kHz'e çevirir (en fazla 10 sn)"}</span>
                  <input type="file" accept=".wav,audio/wav,audio/x-wav" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); setSource('upload'); } e.target.value = ''; }} />
                </label>
              )}
              {source === 'mic' && (
                <div className="space-y-2 rounded-xl border border-line bg-sunken p-3">
                  <button className="btn btn-primary w-full" onClick={() => void record()} disabled={recProgress !== null}>
                    {recProgress !== null ? <><Loader2 size={15} className="animate-spin" /> Kaydediliyor <span className="num">%{Math.round(recProgress * 100)}</span></> : <><Mic size={15} /> Kaydet ve Sönümle (3–4 sn)</>}
                  </button>
                  {recProgress !== null && (
                    <div className="h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full bg-cobalt transition-all" style={{ width: `${recProgress * 100}%` }} /></div>
                  )}
                  <p className="text-xs leading-snug text-ink-3">{recorded ? 'Mikrofon kaydı alındı ve FxNLMS motorundan geçirildi. Yeniden kaydetmek için düğmeye basın.' : 'Ortam gürültüsü kaydetmek için düğmeye basın (mikrofon izni gerekir).'}</p>
                </div>
              )}
            </div>

            {/* 2. ANC modu */}
            <div className="space-y-3">
              <GroupLabel n="02" icon={ShieldCheck}>ANC Modu</GroupLabel>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="ANC modu">
                {MODES.map((m) => {
                  const on = params.mode === m.id;
                  const I = MODE_ICON[m.id];
                  const tone = m.id === 'off' ? 'var(--c-danger)' : m.id === 'passive' ? 'var(--c-warn)' : 'var(--c-accent)';
                  return (
                    <button
                      key={m.id} role="radio" aria-checked={on} onClick={() => set('mode', m.id)} title={m.hint}
                      className={cx('relative flex min-h-[84px] flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition', on ? 'bg-card' : 'border-line bg-card hover:bg-sunken')}
                      style={on ? { borderColor: tone, boxShadow: `0 0 0 1px ${tone}` } : undefined}
                    >
                      <span className="flex w-full items-center justify-between">
                        <I size={17} style={{ color: on ? tone : 'var(--c-ink-3)' }} aria-hidden />
                        <span className={cx('h-4 w-4 rounded-full border-2 transition', on ? 'border-[5px]' : 'border-line-strong')} style={on ? { borderColor: tone } : undefined} aria-hidden />
                      </span>
                      <span className="text-[13px] font-semibold leading-tight text-ink">{m.label}</span>
                      <span className="text-[11px] leading-snug text-ink-3">{m.hint}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. DSP parametreleri */}
            <div className="space-y-4">
              <GroupLabel n="03" icon={Gauge}>DSP Parametreleri</GroupLabel>
              <RangeSlider id="p-delay" label="Sistem Gecikmesi" value={params.delay_ms} min={0} max={5} step={0.1} unit=" ms" display={params.delay_ms.toFixed(1)} onChange={(v) => set('delay_ms', v)} warn={params.delay_ms >= 2.5} note="Artarsa nedensellik bozulur; önce yüksek frekans kaybolur." />
              <RangeSlider id="p-phase" label="Faz Sapması" value={params.phase_error_deg} min={0} max={180} step={5} unit="°" onChange={(v) => set('phase_error_deg', v)} warn={params.phase_error_deg >= 60} note="Yakınsamış anti-gürültüye uygulanır: 180° = yapıcı girişim." />
              <RangeSlider id="p-taps" label="Filtre Uzunluğu" value={params.filter_length} min={16} max={128} step={8} unit=" tap" onChange={(v) => set('filter_length', v)} />
              <RangeSlider id="p-mu" label="Öğrenme Hızı (μ)" value={params.step_size} min={0.005} max={0.3} step={0.005} display={params.step_size.toFixed(3)} onChange={(v) => set('step_size', Number(v.toFixed(3)))} warn={Boolean(effMuLimited)} note={effMuLimited && r ? <>Kararlılık için etkin μ = <span className="num font-semibold text-warn-ink">{r.params.step_size_effective}</span></> : undefined} />
            </div>

            {/* 4. Güvenlik & profil */}
            <div className="space-y-1">
              <GroupLabel n="04" icon={ShieldAlert}>Güvenlik &amp; Profil</GroupLabel>
              <div className="-mx-3 pt-1">
                <Switch
                  checked={params.exam_mode} tone="cobalt"
                  onChange={(v) => { set('exam_mode', v); setExamMode(v); }}
                  label="Sınav Modu (Maksimum İzolasyon)" description="Dış konuşma / koridor bantlarını da bastırır"
                />
                <Switch
                  checked={params.siren_bypass_enabled} tone="accent"
                  onChange={(v) => set('siren_bypass_enabled', v)}
                  label="Acil Durum Siren Bypass" description="Siren algılanınca anti-gürültü sıfırlanır"
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-line pt-4">
              <button className="btn btn-teal h-11 w-full" onClick={() => void run()} disabled={!input || loading}>
                {loading ? <><Loader2 size={16} className="animate-spin" /> FxNLMS çalışıyor…</> : <><Zap size={16} /> ANC Motorunu Çalıştır</>}
              </button>
              <button className="btn btn-quiet w-full text-xs" onClick={() => setParams(DEFAULTS)}><RotateCcw size={14} /> Varsayılanlara dön</button>
              {error && <div className="flex gap-2 rounded-lg border border-danger/35 bg-danger-soft p-2.5 text-xs text-danger-ink" role="alert"><AlertTriangle size={14} className="mt-0.5 shrink-0" />{error}</div>}
            </div>
          </div>
        </aside>

        {/* ============ SAĞ: SONUÇLAR ============ */}
        <div className="min-w-0 space-y-5">
          {/* KPI bandı */}
          <Card className="overflow-hidden">
            <div className="grid grid-cols-2 2xl:grid-cols-4 [&>*]:border-line [&>*:nth-child(odd)]:border-r [&>*:nth-child(-n+2)]:border-b 2xl:[&>*]:border-b-0 2xl:[&>*:not(:last-child)]:border-r">
              <div className="p-4 sm:p-5">
                <Stat icon={School} label="Sınıf İçi Seviye" value={r ? r.levels_dbfs.cancelled.toFixed(1) : '—'} unit="dBFS"
                  sub={r ? <>Dış gürültü <span className="num text-ink-2">{r.levels_dbfs.original.toFixed(1)} dBFS</span></> : 'Sonuç bekleniyor'} />
              </div>
              <div className="p-4 sm:p-5">
                <Stat icon={Activity} label="Toplam Azalma" tone="accent" value={r ? fmtReduction(r.reduction_db.total_vs_original) : '—'} unit="dB" sub="Pasif + aktif" />
              </div>
              <div className="p-4 sm:p-5">
                <Stat icon={RadioTower} label="Aktif ANC Katkısı" tone={r && r.reduction_db.anc_only_vs_passive < 0 ? 'danger' : 'cobalt'} value={r ? fmtReduction(r.reduction_db.anc_only_vs_passive) : '—'} unit="dB" sub="Pasif yalıtıma ek" />
              </div>
              <div className="p-4 sm:p-5">
                <Stat icon={Timer} label="Yakınsama Süresi" value={!r || r.convergence_time_ms === null ? '—' : Math.round(r.convergence_time_ms)} unit={r && r.convergence_time_ms !== null ? 'ms' : undefined}
                  sub={r ? (r.causality.causal
                    ? <span className="inline-flex items-center gap-1 text-ok-ink"><CheckCircle2 size={12} /> Nedensel · pay <span className="num">{r.causality.margin_ms.toFixed(2)} ms</span></span>
                    : <span className="inline-flex items-center gap-1 font-semibold text-danger-ink"><AlertTriangle size={12} /> Nedensellik İHLALİ (<span className="num">{r.causality.margin_ms.toFixed(2)} ms</span>)</span>)
                    : 'Sonuç bekleniyor'}
                />
                {r?.diverged && <div className="mt-2"><Badge tone="danger" icon={AlertTriangle}>Kararsızlık</Badge></div>}
              </div>
            </div>
          </Card>

          <ExamCarAncScene result={r} params={params} onToggleAnc={(enabled) => set('mode', enabled ? 'hybrid' : 'off')} />

          {!r && online !== false && (
            <Card className="flex items-center gap-3 p-6 text-sm text-ink-3"><Loader2 className="animate-spin text-cobalt" size={18} /> Backend'den ilk sonuç bekleniyor…</Card>
          )}

          {r && (
            <>
              <Card className="space-y-4 p-4 sm:p-5">
                <SectionHeader icon={AudioLines} eyebrow="Dinleme Testi" title="A/B Gerçek Dinleme" description="Orijinal · Anti-gürültü · ANC sonrası — tek zaman çizgisinde senkron." />
                <AbPlayer original={r.original_wav_b64} antinoise={r.antinoise_wav_b64} cancelled={r.cancelled_wav_b64} />
              </Card>

              <Instrument
                title="3 Kanallı Dalga Osiloskobu"
                meta={<span>fs {r.fs} Hz</span>}
                legend={[
                  { label: 'CH1 Gelen', color: INSTRUMENT.blue },
                  { label: 'CH2 Anti-gürültü', color: INSTRUMENT.teal },
                  { label: 'CH3 Bileşke', color: INSTRUMENT.green },
                ]}
              >
                <Oscilloscope wf={r.waveform} />
              </Instrument>

              <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_300px]">
                <Instrument
                  title="Frekans Spektrumu · FFT / Welch"
                  meta={<span>50–4000 Hz · log</span>}
                  legend={[
                    { label: 'Orijinal', color: INSTRUMENT.blue },
                    { label: 'Yalnızca Pasif', color: INSTRUMENT.amber, dashed: true },
                    { label: 'ANC Sonrası', color: INSTRUMENT.teal },
                  ]}
                >
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <LineChart data={spec} margin={{ left: 0, right: 12, top: 8, bottom: 0 }}>
                        <CartesianGrid stroke={INSTRUMENT.grid} strokeDasharray="2 4" />
                        <XAxis dataKey="f" type="number" scale="log" domain={[50, 4000]} ticks={[50, 100, 200, 500, 1000, 2000, 4000]} tick={axisTick} stroke={INSTRUMENT.grid} unit=" Hz" allowDataOverflow />
                        <YAxis tick={axisTick} stroke={INSTRUMENT.grid} width={52} unit=" dB" domain={['auto', 'auto']} />
                        <Tooltip {...INSTRUMENT.tooltip} formatter={dbFmt} labelFormatter={(l) => (l == null || Number.isNaN(Number(l)) ? '' : `${Number(l).toFixed(0)} Hz`)} />
                        <Line type="monotone" dataKey="Orijinal" stroke={INSTRUMENT.blue} strokeWidth={2} dot={false} isAnimationActive={false} />
                        <Line type="monotone" dataKey="Yalnızca Pasif" stroke={INSTRUMENT.amber} strokeWidth={1.75} dot={false} strokeDasharray="6 4" isAnimationActive={false} />
                        <Line type="monotone" dataKey="ANC Sonrası" stroke={INSTRUMENT.teal} strokeWidth={2.75} dot={false} isAnimationActive={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </Instrument>
                <div className="grid min-w-0 content-start gap-3 sm:grid-cols-3 2xl:grid-cols-1">
                  <div className="eyebrow sm:col-span-3 2xl:col-span-1">Bant Bazlı Gerçek Azalma</div>
                  <BandCard title="80–400 Hz · uğultu" anc={r.band_reduction_anc_only_db.low_80_400hz_db} total={r.band_reduction_db.low_80_400hz_db} passive={r.band_reduction_passive_db.low_80_400hz_db} />
                  <BandCard title="400–1000 Hz · orta" anc={r.band_reduction_anc_only_db.mid_400_1000hz_db} total={r.band_reduction_db.mid_400_1000hz_db} passive={r.band_reduction_passive_db.mid_400_1000hz_db} />
                  <BandCard title="1–4 kHz · tiz / korna" anc={r.band_reduction_anc_only_db.high_1000_4000hz_db} total={r.band_reduction_db.high_1000_4000hz_db} passive={r.band_reduction_passive_db.high_1000_4000hz_db} />
                </div>
              </div>

              <Instrument
                title="FxNLMS Yakınsama (Öğrenme) Eğrisi"
                meta={<span>ilk 2 sn · 50 ms blok</span>}
                legend={[
                  { label: "Gürültü (ANC'siz)", color: INSTRUMENT.blue },
                  { label: 'Artık hata (ANC ile)', color: INSTRUMENT.red },
                ]}
              >
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <LineChart data={r.convergence} margin={{ left: 0, right: 12, top: 8, bottom: 0 }}>
                      <CartesianGrid stroke={INSTRUMENT.grid} strokeDasharray="2 4" />
                      <XAxis dataKey="t_ms" tick={axisTick} stroke={INSTRUMENT.grid} unit=" ms" />
                      <YAxis tick={axisTick} stroke={INSTRUMENT.grid} width={52} unit=" dB" domain={['auto', 'auto']} />
                      <Tooltip {...INSTRUMENT.tooltip} formatter={dbFmt} labelFormatter={(l) => `${l} ms`} />
                      <Line type="monotone" dataKey="disturbance_db" name="Gürültü (ANC'siz)" stroke={INSTRUMENT.blue} strokeWidth={2} dot={false} isAnimationActive={false} />
                      <Line type="monotone" dataKey="residual_db" name="Artık hata (ANC ile)" stroke={INSTRUMENT.red} strokeWidth={2.5} dot={false} isAnimationActive={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Instrument>
            </>
          )}

          <Card className="space-y-4 p-4 sm:p-5">
            <SectionHeader icon={Workflow} eyebrow="Sinyal Zinciri" title="Sınıf / Pencere ANC Mekanizması — Gerçek Sinyal Akışı" />
            <ClassroomFlow r={r} />
          </Card>

          {r && commentary && (
            <Card className="overflow-hidden">
              <div className="border-b border-line p-4 sm:p-5">
                <SectionHeader
                  icon={FlaskConical} eyebrow="Bilimsel Yorum" title="Deney Özeti"
                  actions={<Badge tone={commentary.source === 'ollama' ? 'cobalt' : 'neutral'} icon={Sparkles}>{commentary.source === 'ollama' ? `Yerel LLM (${commentary.model ?? 'ollama'})` : 'Deterministik fizik yorumu'}</Badge>}
                />
              </div>
              <div className="space-y-3 p-4 sm:p-5">
                <div className="max-w-[78ch] space-y-3 text-[14.5px] leading-[1.75] text-ink-2">
                  {(commentary.text || '').split('\n\n').map((p, i) => <p key={i}>{p}</p>)}
                </div>
                {commentary.bullets.length > 0 && (
                  <ul className="grid gap-2 pt-1 md:grid-cols-2">
                    {commentary.bullets.map((b) => (
                      <li key={b} className="flex gap-2 rounded-lg border border-line bg-sunken px-3 py-2 text-sm leading-snug text-ink-2">
                        <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-accent" aria-hidden />{b}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
