import { useEffect, useRef, useState } from 'react';
import { Activity, Ambulance, AudioWaveform, BrainCircuit, Car, CheckCircle2, Crosshair, GraduationCap, Layers, ListChecks, MessageSquare, Mic, MicOff, PlayCircle, ShieldAlert, ShieldCheck } from 'lucide-react';
import { SENSORS } from '../data/mockData';
import { CLASS_LABELS, decideAnc, simScores, synthSpectrum, type AncAction, type DetectKind, type Scores } from '../utils/audioClassifier';
import { useStore } from '../store';
import { Badge, Card, Instrument, SectionHeader, Switch, TONE_SOFT_BG, TONE_VAR, cx, type Tone } from '../components/ui';

const BAR_TONE: Record<DetectKind, string> = { rumble: 'var(--c-cobalt)', highfreq: 'var(--c-warn)', speech: 'var(--c-violet)', siren: 'var(--c-danger)' };
const ICONS: Record<DetectKind, typeof Car> = { rumble: Car, highfreq: AudioWaveform, speech: MessageSquare, siren: Ambulance };
const ACTION: Record<AncAction, { tone: Tone; icon: typeof Car; tag: string }> = {
  idle: { tone: 'neutral', icon: Activity, tag: 'İZLEME' },
  anc_active: { tone: 'accent', icon: ShieldCheck, tag: 'ANC AKTİF' },
  passive_dominant: { tone: 'warn', icon: Layers, tag: 'PASİF BASKIN' },
  partial: { tone: 'cobalt', icon: Activity, tag: 'KISMİ' },
  bypass: { tone: 'danger', icon: ShieldAlert, tag: 'BYPASS' },
};
const MONO = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';

export default function AudioAnalysis() {
  const s = useStore();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [scores, setScores] = useState<Scores>({ rumble: 0, highfreq: 0, speech: 0, siren: 0 });
  const live = useRef({ scenario: s.scenario, frame: s.micFrame, mic: s.micMode, getSpec: s.getSpectrum });
  live.current = { scenario: s.scenario, frame: s.micFrame, mic: s.micMode, getSpec: s.getSpectrum };

  useEffect(() => {
    const c = canvas.current!;
    const ctx = c.getContext('2d')!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = 800, H = 260;
    c.width = W * dpr; c.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    let raf = 0;
    let smooth: Scores = { rumble: 0, highfreq: 0, speech: 0, siren: 0 };
    let lastBars = 0;
    const draw = (ts: number) => {
      const t = ts / 1000;
      const L = live.current;
      const real = L.mic !== 'off' ? L.getSpec() : null;
      const spec = real ?? synthSpectrum(L.scenario, t, 128);
      const plotH = H - 22;
      ctx.fillStyle = '#070D1A'; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(148,163,184,.12)'; ctx.lineWidth = 1;
      for (let i = 1; i < 5; i++) { const y = Math.round((plotH / 5) * i) + .5; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      for (let i = 1; i < 4; i++) { const x = Math.round((W / 4) * i) + .5; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, plotH); ctx.stroke(); }
      const bw = W / spec.length;
      for (let i = 0; i < spec.length; i++) {
        const h = (spec[i] / 255) * (plotH - 18);
        const g = ctx.createLinearGradient(0, plotH, 0, plotH - h);
        g.addColorStop(0, '#0F766E'); g.addColorStop(0.6, '#2DD4BF'); g.addColorStop(1, spec[i] > 190 ? '#F87171' : '#93C5FD');
        ctx.fillStyle = g; ctx.fillRect(i * bw + 1, plotH - h, Math.max(1, bw - 2), h);
      }
      ctx.fillStyle = '#94A3B8'; ctx.font = `10.5px ${MONO}`;
      ['0', '2 kHz', '4 kHz', '6 kHz', '8 kHz'].forEach((l, i) => {
        const x = (i * W) / 4;
        const w = ctx.measureText(l).width;
        ctx.fillText(l, i === 0 ? 4 : i === 4 ? W - w - 4 : x - w / 2, H - 6);
      });
      const target: Scores = L.mic === 'ai' && L.frame ? L.frame.scores : simScores(L.scenario, t);
      (Object.keys(smooth) as DetectKind[]).forEach((k) => { smooth[k] += (target[k] - smooth[k]) * 0.15; });
      if (ts - lastBars > 100) { lastBars = ts; setScores({ ...smooth }); }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const decision = decideAnc(scores, s.examMode);
  const act = ACTION[decision.action];
  const realSpec = s.micMode !== 'off';
  const scenarios: { k: DetectKind; title: string; sub: string; tone: Tone }[] = [
    { k: 'rumble', title: 'Düşük Frekanslı Uğultu', sub: '80–400 Hz · trafik / motor → ANC aktif', tone: 'cobalt' },
    { k: 'highfreq', title: 'Yüksek Frekanslı Ani Gürültü', sub: '> 1 kHz · korna → çift cam pasif baskın', tone: 'warn' },
    { k: 'speech', title: 'Dış Konuşma / Bahçe Sesi', sub: s.examMode ? '300–3000 Hz · Sınav Modu → maks. izolasyon' : '300–3000 Hz → kısmi sönümleme', tone: 'accent' },
    { k: 'siren', title: 'Ambulans Sireni', sub: '650–1500 Hz tarama → otomatik BYPASS', tone: 'danger' },
  ];

  return (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-3">
          <Instrument
            title="Canlı FFT Spektrum Analizörü"
            status={<span className={cx('rounded px-1.5 py-0.5 font-semibold', realSpec ? 'bg-[#2DD4BF]/15 text-[#5EEAD4]' : 'bg-[#FBBF24]/15 text-[#FCD34D]')}>{realSpec ? 'CANLI MİKROFON' : 'SİMÜLE'}</span>}
            meta={s.micFrame ? <span><span className="text-inst-ink">{s.micFrame.db.toFixed(0)} dB</span> · {s.micFrame.label}</span> : <span>0–8 kHz · 128 bin</span>}
          >
            <canvas ref={canvas} width={800} height={260} className="block h-auto w-full rounded-lg" role="img" aria-label="Canlı FFT frekans spektrumu" />
          </Instrument>
          <Card className="flex flex-wrap items-center gap-3 px-4 py-3">
            <button className={cx('btn', s.micMode === 'off' ? 'btn-primary' : 'btn-ghost')} onClick={() => (s.micMode === 'off' ? s.startMic() : s.stopMic())}>
              {s.micMode === 'off' ? <><Mic size={16} /> Mikrofonu Aç (YAMNet)</> : <><MicOff size={16} /> Mikrofonu Kapat</>}
            </button>
            <span className="min-w-0 flex-1 text-xs leading-snug text-ink-3">
              {s.micMode === 'ai' ? 'YAMNet canlı: sınıf → ANC Karar Motoru; siren → otomatik bypass.' : s.micMode === 'mic' ? 'Yalnızca dB/FFT (model yüklenemedi).' : s.micMode === 'loading' ? 'Model yükleniyor…' : 'Mikrofon kapalı: hazır senaryolar ile çalışır.'}
            </span>
          </Card>
        </div>

        <Card className="p-4 sm:p-5">
          <SectionHeader icon={BrainCircuit} eyebrow="Sınıflandırıcı" title="Ses Sınıfı Olasılıkları" />
          <div className="mt-4 space-y-4">
            {(Object.keys(CLASS_LABELS) as DetectKind[]).map((k) => {
              const I = ICONS[k];
              const pct = Math.round(scores[k] * 100);
              return (
                <div key={k}>
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="flex min-w-0 items-center gap-2 font-semibold text-ink">
                      <I size={15} style={{ color: BAR_TONE[k] }} aria-hidden className="shrink-0" />
                      <span className="truncate">{CLASS_LABELS[k].title}</span>
                    </span>
                    <span className="num w-12 text-right font-semibold text-ink">%{pct}</span>
                  </div>
                  <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={CLASS_LABELS[k].title}>
                    <div className="h-full rounded-full transition-[width] duration-150" style={{ width: `${Math.min(100, scores[k] * 100)}%`, background: BAR_TONE[k] }} />
                  </div>
                  <div className="mt-1 truncate text-[11px] text-ink-3" title={CLASS_LABELS[k].yamnet}><span className="num">{CLASS_LABELS[k].band}</span> · YAMNet: {CLASS_LABELS[k].yamnet}</div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* ANC Karar Motoru */}
      <Card className="overflow-hidden" style={{ borderColor: act.tone === 'neutral' ? undefined : `color-mix(in srgb, ${TONE_VAR[act.tone]} 45%, transparent)` }}>
        <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex gap-4 p-4 sm:p-5">
            <span className={cx('flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border', TONE_SOFT_BG[act.tone])}><act.icon size={24} aria-hidden /></span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="eyebrow">Pencere ANC Karar Motoru</span>
                <Badge tone={act.tone} solid={act.tone === 'danger'}>{act.tag}</Badge>
              </div>
              <div className="mt-1 text-lg font-bold leading-snug text-ink">{decision.title}</div>
              <p className="mt-1 max-w-[70ch] text-sm leading-relaxed text-ink-2">{decision.detail}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Badge tone={s.sirenActive ? 'danger' : 'neutral'} icon={s.sirenActive ? ShieldAlert : ShieldCheck}>Güvenlik kilidi: {s.sirenActive ? 'BYPASS AKTİF' : 'pasif'}</Badge>
                <Badge tone={s.examMode ? 'cobalt' : 'neutral'} icon={GraduationCap}>{s.examMode ? 'Sınav Modu (Maksimum İzolasyon)' : 'Normal Ders Modu'}</Badge>
              </div>
            </div>
          </div>
          <div className="flex items-center border-t border-line bg-sunken px-2 py-2 lg:border-t-0 lg:border-l">
            <Switch checked={s.examMode} onChange={s.setExamMode} tone="cobalt" label="Sınav Modu" description="Dış konuşmayı da kes" />
          </div>
        </div>
      </Card>

      {/* Test senaryoları */}
      <Card className="p-4 sm:p-5">
        <SectionHeader
          icon={PlayCircle} eyebrow="Demo" title="Tek Tıkla Canlı Test Senaryoları"
          actions={
            <label className="flex items-center gap-2 text-sm font-semibold text-ink-2">
              <Crosshair size={15} aria-hidden /> Hedef sensör
              <select className="h-10 max-w-[240px] rounded-lg border border-line-strong bg-card px-2.5 text-sm text-ink" value={s.selectedId} onChange={(e) => s.setSelectedId(e.target.value)}>
                {SENSORS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
          }
        />
        <div className="mt-4 grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
          {scenarios.map((x, i) => {
            const I = ICONS[x.k];
            const running = s.scenario === x.k;
            return (
              <button key={x.k} onClick={() => s.runScenario(x.k)}
                className={cx('group relative flex min-h-[96px] items-start gap-3 overflow-hidden rounded-xl border bg-card p-3.5 text-left transition hover:bg-sunken', running ? 'ring-2' : 'border-line')}
                style={running ? { borderColor: TONE_VAR[x.tone], ['--tw-ring-color' as string]: TONE_VAR[x.tone] } : undefined}
              >
                <span className="absolute inset-y-0 left-0 w-1" style={{ background: TONE_VAR[x.tone] }} aria-hidden />
                <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border', TONE_SOFT_BG[x.tone])}><I size={19} aria-hidden /></span>
                <span className="min-w-0 flex-1">
                  <span className="num block text-[10px] font-semibold text-ink-3">SENARYO 0{i + 1}{running && ' · ÇALIŞIYOR'}</span>
                  <span className="mt-0.5 block text-sm font-semibold leading-tight text-ink">{x.title}</span>
                  <span className="mt-1 block text-xs leading-snug text-ink-3">{x.sub}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Card>

      <Card className="p-4 sm:p-5">
        <SectionHeader icon={ListChecks} eyebrow="Kural Tablosu" title="Sınıflandırma → ANC Karar Kuralları" />
        <div className="mt-4 overflow-x-auto rounded-xl border border-line">
          <table className="data-table min-w-[640px]">
            <thead><tr>{['Algılanan Ses', 'Frekans', 'ANC Kararı'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>
              {([
                ['Düşük Frekanslı Sürekli Uğultu', '80–400 Hz', 'ANC Aktif (Yüksek Sönümleme)', 'accent', ShieldCheck],
                ['Yüksek Frekanslı Ani Gürültü', '> 1 kHz', 'Çift Cam / Cephe Pasif Yalıtımı Baskın (ANC Sınırı)', 'warn', Layers],
                ['Dış Konuşma / Bahçe / Koridor', '300–3000 Hz', s.examMode ? 'MAKSİMUM İZOLASYON (Sınav Modu — dış konuşma bastırılır)' : 'Kısmi Sönümleme (Normal Mod)', 'cobalt', CheckCircle2],
                ['Acil Durum Sireni (Ambulans / İtfaiye / Polis)', '650–1500 Hz tarama', 'OTOMATİK BYPASS (Şeffaf Mod)', 'danger', ShieldAlert],
              ] as [string, string, string, Tone, typeof Car][]).map(([a, b, c, tone, I]) => (
                <tr key={a}>
                  <td className="font-semibold text-ink">{a}</td>
                  <td className="num whitespace-nowrap">{b}</td>
                  <td><span className="inline-flex items-start gap-2 font-medium" style={{ color: `var(--c-${tone}-ink)` }}><I size={15} className="mt-0.5 shrink-0" aria-hidden />{c}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
