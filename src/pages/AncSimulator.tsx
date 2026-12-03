import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, FileAudio, Loader2, Mic, Play, ServerCrash, ShieldAlert } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import AbPlayer from '../components/anc/AbPlayer';
import ClassroomFlow from '../components/anc/ClassroomFlow';
import Oscilloscope from '../components/anc/Oscilloscope';
import ExamCarAncScene from '../components/ExamCarAncScene';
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

type Source = 'scenario' | 'upload' | 'mic';

const DEFAULTS: AncParams = { mode: 'hybrid', filter_length: 64, step_size: 0.08, delay_ms: 0, phase_error_deg: 0, siren_bypass_enabled: true, exam_mode: true };

function Slider({ label, value, min, max, step, unit, onChange, note }: {
  label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void; note?: string;
}) {
  return (
    <div>
      <div className="flex justify-between text-sm"><span className="font-medium">{label}</span><b className="tabular-nums">{value}{unit}</b></div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-blue-700" />
      {note && <div className="text-[11px] text-slate-500 -mt-1">{note}</div>}
    </div>
  );
}

function BandCard({ title, anc, total, passive }: { title: string; anc: number; total: number; passive: number }) {
  const good = anc >= 10, bad = anc < 0;
  return (
    <div className={`rounded-xl p-3 border ${good ? 'bg-emerald-50 border-emerald-200' : bad ? 'bg-red-50 border-red-200' : 'bg-slate-50 border-slate-200'}`}>
      <div className="text-xs text-slate-600 font-medium">{title}</div>
      <div className={`text-2xl font-extrabold tabular-nums ${good ? 'text-emerald-700' : bad ? 'text-red-600' : 'text-slate-800'}`}>{anc >= 0 ? '−' : '+'}{Math.abs(anc).toFixed(1)} dB</div>
      <div className="text-[11px] text-slate-500">ANC katkısı • toplam −{total.toFixed(1)} dB (pasif −{passive.toFixed(1)})</div>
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

  return (
    <div className="space-y-5">
      {online === false && (
        <div className="card p-4 border-red-300 bg-red-50 flex items-start gap-3">
          <ServerCrash className="text-red-600 shrink-0" />
          <div className="text-sm text-red-800">
            <b>Python ANC backend'ine ulaşılamıyor</b> ({API_BASE}). Gerçek FxNLMS işlemi backend'de çalışır: <code>START-ALL.bat</code> ile başlatın veya
            <code> cd backend && uvicorn main:app --reload --port 8000</code>.
            <button className="btn btn-ghost ml-3 !py-1" onClick={() => void checkBackend()}>Yeniden dene</button>
          </div>
        </div>
      )}

      <ExamCarAncScene
        result={r}
        params={params}
        onToggleAnc={(enabled) => set('mode', enabled ? 'hybrid' : 'off')}
      />

      <div className="card p-4">
        <div className="font-semibold mb-3">Sınıf / Pencere ANC Mekanizması — Gerçek Sinyal Akışı</div>
        <ClassroomFlow r={r} />
      </div>

      {sirenBanner && r && (
        r.bypass.bypass_triggered ? (
          <div className="siren-banner text-white rounded-xl px-5 py-3 flex items-center gap-3 font-semibold text-sm" role="alert">
            <ShieldAlert size={22} className="shrink-0" />
            ACİL DURUM SİRENİ ALGILANDI (≈{Math.round(r.bypass.first_detect_ms ?? 0)} ms): Pencere ANC otomatik BYPASS. Anti-gürültü çıkışı sıfırlandı; siren maskelenmeden sınıfa ulaşıyor
            (sinyalin %{Math.round(r.bypass.bypassed_fraction * 100)}'inde bypass aktifti).
          </div>
        ) : (
          <div className="rounded-xl px-5 py-3 flex items-center gap-3 text-sm bg-amber-100 text-amber-900 border border-amber-300">
            <AlertTriangle size={20} className="shrink-0" />
            {!r.bypass.bypass_enabled ? 'UYARI: Siren algılandı ancak "Acil Durum Siren Bypass" kapalı — ANC acil durum sesini maskeleyebilir.' : 'Siren algılandı; seçili modda aktif ANC olmadığından bypass gerekmedi.'}
          </div>
        )
      )}

      <div className="grid xl:grid-cols-3 gap-5">
        <div className="card p-4 xl:col-span-2 space-y-4">
          <div className="font-semibold">1) Ses Girişi</div>
          <div className="flex flex-wrap gap-2">
            <button className={`btn ${source === 'scenario' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setSource('scenario')}><Play size={15} /> Hazır Gerçekçi Senaryolar</button>
            <label className={`btn cursor-pointer ${source === 'upload' ? 'btn-primary' : 'btn-ghost'}`}>
              <FileAudio size={15} /> Kendi Sesini Yükle (.wav)
              <input type="file" accept=".wav,audio/wav,audio/x-wav" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); setSource('upload'); } e.target.value = ''; }} />
            </label>
            <button className={`btn ${source === 'mic' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => void record()} disabled={recProgress !== null}>
              {recProgress !== null ? <><Loader2 size={15} className="animate-spin" /> Kaydediliyor %{Math.round(recProgress * 100)}</> : <><Mic size={15} /> Mikrofonla Kaydet ve Sönümle (3–4 sn)</>}
            </button>
          </div>
          {source === 'scenario' && (
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-2">
              {scenarios.map((s) => (
                <button key={s.id} onClick={() => setScenario(s.id)} className={`text-left p-3 rounded-lg border-2 transition ${scenario === s.id ? 'border-cobalt bg-blue-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                  <div className="font-semibold text-sm">{s.name}</div>
                  <div className="text-xs text-slate-600 mt-0.5">{s.description}</div>
                </button>
              ))}
            </div>
          )}
          {source === 'upload' && <div className="text-sm text-slate-600">{file ? <>Yüklenen: <b>{file.name}</b> ({(file.size / 1024).toFixed(0)} KB) — backend mono 16 kHz'e çevirir (en fazla 10 sn).</> : 'Bir .wav dosyası seçin.'}</div>}
          {source === 'mic' && <div className="text-sm text-slate-600">{recorded ? 'Mikrofon kaydı alındı ve FxNLMS motorundan geçirildi. Yeniden kaydetmek için düğmeye basın.' : 'Ortam gürültüsü kaydetmek için düğmeye basın (mikrofon izni gerekir).'}</div>}
        </div>

        <div className="card p-4 space-y-3">
          <div className="font-semibold">2) Mühendislik Kontrol Paneli</div>
          <div className="grid grid-cols-2 gap-2">
            {MODES.map((m) => (
              <button key={m.id} title={m.hint} onClick={() => set('mode', m.id)} className={`btn !py-2 !text-xs ${params.mode === m.id ? 'btn-primary' : 'btn-ghost'}`}>{m.label}</button>
            ))}
          </div>
          <Slider label="Sistem Gecikmesi" value={params.delay_ms} min={0} max={5} step={0.1} unit=" ms" onChange={(v) => set('delay_ms', v)} note="Artarsa nedensellik bozulur; önce yüksek frekans kaybolur" />
          <Slider label="Faz Sapması" value={params.phase_error_deg} min={0} max={180} step={5} unit="°" onChange={(v) => set('phase_error_deg', v)} note="Yakınsamış anti-gürültüye uygulanır: 180° = yapıcı girişim" />
          <Slider label="Filtre Uzunluğu" value={params.filter_length} min={16} max={128} step={8} unit=" tap" onChange={(v) => set('filter_length', v)} />
          <Slider label="Öğrenme Hızı (μ)" value={params.step_size} min={0.005} max={0.3} step={0.005} unit="" onChange={(v) => set('step_size', Number(v.toFixed(3)))} note={r && r.params.step_size_effective < params.step_size - 1e-4 ? `Kararlılık için etkin μ = ${r.params.step_size_effective}` : undefined} />
          <label className="flex items-center justify-between gap-3 cursor-pointer select-none pt-1">
            <div>
              <span className="text-sm font-medium block">Sınav Modu (Maksimum İzolasyon)</span>
              <span className="text-[11px] text-slate-500">Dış konuşma/koridor bantlarını da bastırır</span>
            </div>
            <input type="checkbox" className="sr-only peer" checked={params.exam_mode} onChange={(e) => { set('exam_mode', e.target.checked); setExamMode(e.target.checked); }} />
            <span className="w-11 h-6 shrink-0 rounded-full bg-slate-300 peer-checked:bg-cobalt relative transition after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:bg-white after:rounded-full after:transition peer-checked:after:translate-x-5" />
          </label>
          <label className="flex items-center justify-between gap-3 cursor-pointer select-none pt-1">
            <span className="text-sm font-medium">Acil Durum Siren Bypass</span>
            <input type="checkbox" className="sr-only peer" checked={params.siren_bypass_enabled} onChange={(e) => set('siren_bypass_enabled', e.target.checked)} />
            <span className="w-11 h-6 shrink-0 rounded-full bg-slate-300 peer-checked:bg-teal2 relative transition after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:bg-white after:rounded-full after:transition peer-checked:after:translate-x-5" />
          </label>
          <button className="btn btn-teal w-full" onClick={() => void run()} disabled={!input || loading}>
            {loading ? <><Loader2 size={16} className="animate-spin" /> FxNLMS çalışıyor…</> : 'ANC Motorunu Şimdi Çalıştır'}
          </button>
          <button className="btn btn-ghost w-full !py-1.5 !text-xs" onClick={() => setParams(DEFAULTS)}>Varsayılanlara dön</button>
          {error && <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2">{error}</div>}
        </div>
      </div>

      {r && (
        <>
          <div className="card p-4 space-y-3">
            <div className="font-semibold">3) A/B Gerçek Dinleme — Orijinal / Anti-Gürültü / ANC Sonrası</div>
            <AbPlayer original={r.original_wav_b64} antinoise={r.antinoise_wav_b64} cancelled={r.cancelled_wav_b64} />
          </div>

          <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="card p-4"><div className="text-xs text-slate-500">Sınıf İçi Seviye</div><div className="text-2xl font-extrabold tabular-nums">{r.levels_dbfs.cancelled.toFixed(1)} dBFS</div><div className="text-xs text-slate-500">Dış gürültü {r.levels_dbfs.original.toFixed(1)} dBFS</div></div>
            <div className="card p-4"><div className="text-xs text-slate-500">Toplam Azalma</div><div className="text-2xl font-extrabold tabular-nums text-teal2">{r.reduction_db.total_vs_original.toFixed(1)} dB</div><div className="text-xs text-slate-500">Pasif + aktif</div></div>
            <div className="card p-4"><div className="text-xs text-slate-500">Yalnızca Aktif ANC Katkısı</div><div className="text-2xl font-extrabold tabular-nums text-cobalt">{r.reduction_db.anc_only_vs_passive.toFixed(1)} dB</div><div className="text-xs text-slate-500">Pasif yalıtıma ek</div></div>
            <div className="card p-4"><div className="text-xs text-slate-500">Yakınsama Süresi</div><div className="text-2xl font-extrabold tabular-nums">{r.convergence_time_ms === null ? '—' : `${Math.round(r.convergence_time_ms)} ms`}</div><div className="text-xs text-slate-500">{r.causality.causal ? `Nedensel (pay ${r.causality.margin_ms.toFixed(2)} ms)` : <span className="text-red-600 font-semibold">Nedensellik İHLALİ ({r.causality.margin_ms.toFixed(2)} ms)</span>}{r.diverged && ' • kararsızlık!'}</div></div>
          </div>

          <div className="card p-4">
            <div className="font-semibold mb-2">3 Kanallı Gerçek Dalga Osiloskobu</div>
            <Oscilloscope wf={r.waveform} />
          </div>

          <div className="grid xl:grid-cols-3 gap-5">
            <div className="card p-4 xl:col-span-2 min-w-0">
              <div className="font-semibold mb-1">Frekans Spektrumu (FFT / Welch) — 50–4000 Hz</div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <LineChart data={spec} margin={{ left: 0, right: 12, top: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="f" type="number" scale="log" domain={[50, 4000]} ticks={[50, 100, 200, 500, 1000, 2000, 4000]} tick={{ fontSize: 11 }} unit=" Hz" allowDataOverflow />
                    <YAxis tick={{ fontSize: 11 }} width={42} unit=" dB" domain={['auto', 'auto']} />
                    <Tooltip formatter={(v) => (v == null || Number.isNaN(Number(v)) ? '—' : `${Number(v).toFixed(1)} dB`)} labelFormatter={(l) => (l == null || Number.isNaN(Number(l)) ? '' : `${Number(l).toFixed(0)} Hz`)} />
                    <Legend />
                    <Line type="monotone" dataKey="Orijinal" stroke="#1e3a8a" strokeWidth={2} dot={false} isAnimationActive={false} />
                    <Line type="monotone" dataKey="Yalnızca Pasif" stroke="#f59e0b" strokeWidth={1.5} dot={false} strokeDasharray="5 4" isAnimationActive={false} />
                    <Line type="monotone" dataKey="ANC Sonrası" stroke="#0d9488" strokeWidth={2.5} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="space-y-3 min-w-0">
              <div className="text-sm font-semibold">Bant Bazlı Gerçek Azalma</div>
              <BandCard title="80–400 Hz (uğultu)" anc={r.band_reduction_anc_only_db.low_80_400hz_db} total={r.band_reduction_db.low_80_400hz_db} passive={r.band_reduction_passive_db.low_80_400hz_db} />
              <BandCard title="400–1000 Hz (orta)" anc={r.band_reduction_anc_only_db.mid_400_1000hz_db} total={r.band_reduction_db.mid_400_1000hz_db} passive={r.band_reduction_passive_db.mid_400_1000hz_db} />
              <BandCard title="1–4 kHz (tiz / korna)" anc={r.band_reduction_anc_only_db.high_1000_4000hz_db} total={r.band_reduction_db.high_1000_4000hz_db} passive={r.band_reduction_passive_db.high_1000_4000hz_db} />
            </div>
          </div>

          <div className="card p-4 min-w-0">
            <div className="font-semibold mb-1">FxNLMS Yakınsama (Öğrenme) Eğrisi</div>
            <div className="text-xs text-slate-500 mb-2">İlk 2 sn, 50 ms'lik bloklar: artık hata enerjisi, ANC'siz sınıf içi gürültüye karşı.</div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <LineChart data={r.convergence} margin={{ left: 0, right: 12, top: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="t_ms" tick={{ fontSize: 11 }} unit=" ms" />
                  <YAxis tick={{ fontSize: 11 }} width={42} unit=" dB" domain={['auto', 'auto']} />
                  <Tooltip formatter={(v) => (v == null || Number.isNaN(Number(v)) ? '—' : `${Number(v).toFixed(1)} dB`)} />
                  <Legend />
                  <Line type="monotone" dataKey="disturbance_db" name="Gürültü (ANC'siz)" stroke="#1e3a8a" strokeWidth={2} dot={false} isAnimationActive={false} />
                  <Line type="monotone" dataKey="residual_db" name="Artık hata (ANC ile)" stroke="#dc2626" strokeWidth={2.5} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card p-4">
            <div className="flex items-center justify-between mb-2">
              <div className="font-semibold">Bilimsel Deney Özeti</div>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                {(explanation ?? r.commentary).source === 'ollama' ? `Yerel LLM (${(explanation ?? r.commentary).model ?? 'ollama'})` : 'Deterministik fizik yorumu'}
              </span>
            </div>
            <div className="space-y-2 text-sm text-slate-800 leading-relaxed">
              {((explanation ?? r.commentary).text || '').split('\n\n').map((p, i) => <p key={i}>{p}</p>)}
            </div>
            {(explanation ?? r.commentary).bullets.length > 0 && (
              <ul className="mt-3 list-disc pl-5 text-sm text-slate-700 space-y-0.5">
                {(explanation ?? r.commentary).bullets.map((b) => <li key={b}>{b}</li>)}
              </ul>
            )}
          </div>
        </>
      )}
      {!r && online !== false && <div className="card p-6 text-sm text-slate-500 flex items-center gap-2"><Loader2 className="animate-spin" size={16} /> Backend'den ilk sonuç bekleniyor…</div>}
    </div>
  );
}
