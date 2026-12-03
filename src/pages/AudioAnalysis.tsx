import { useEffect, useRef, useState } from 'react';
import { Ambulance, AudioWaveform, Car, MessageSquare } from 'lucide-react';
import { SENSORS } from '../data/mockData';
import { CLASS_LABELS, decideAnc, simScores, synthSpectrum, type AncAction, type DetectKind, type Scores } from '../utils/audioClassifier';
import { useStore } from '../store';

const BAR_COLOR: Record<DetectKind, string> = { rumble: 'bg-cobalt', highfreq: 'bg-amber-500', speech: 'bg-purple-500', siren: 'bg-red-600' };
const ICONS: Record<DetectKind, typeof Car> = { rumble: Car, highfreq: AudioWaveform, speech: MessageSquare, siren: Ambulance };
const ACTION_STYLE: Record<AncAction, string> = {
  idle: 'bg-slate-100 text-slate-700 border-slate-200',
  anc_active: 'bg-emerald-50 text-emerald-900 border-emerald-300',
  passive_dominant: 'bg-amber-50 text-amber-900 border-amber-300',
  partial: 'bg-purple-50 text-purple-900 border-purple-300',
  bypass: 'bg-red-50 text-red-800 border-red-400',
};

export default function AudioAnalysis() {
  const s = useStore();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [scores, setScores] = useState<Scores>({ rumble: 0, highfreq: 0, speech: 0, siren: 0 });
  const live = useRef({ scenario: s.scenario, frame: s.micFrame, mic: s.micMode, getSpec: s.getSpectrum });
  live.current = { scenario: s.scenario, frame: s.micFrame, mic: s.micMode, getSpec: s.getSpectrum };

  useEffect(() => {
    const c = canvas.current!;
    const ctx = c.getContext('2d')!;
    let raf = 0;
    let smooth: Scores = { rumble: 0, highfreq: 0, speech: 0, siren: 0 };
    let lastBars = 0;
    const draw = (ts: number) => {
      const t = ts / 1000;
      const L = live.current;
      const real = L.mic !== 'off' ? L.getSpec() : null;
      const spec = real ?? synthSpectrum(L.scenario, t, 128);
      ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.strokeStyle = 'rgba(148,163,184,.2)'; ctx.lineWidth = 1;
      for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.moveTo(0, (c.height / 5) * i); ctx.lineTo(c.width, (c.height / 5) * i); ctx.stroke(); }
      const bw = c.width / spec.length;
      for (let i = 0; i < spec.length; i++) {
        const h = (spec[i] / 255) * (c.height - 24);
        const g = ctx.createLinearGradient(0, c.height, 0, c.height - h);
        g.addColorStop(0, '#0D9488'); g.addColorStop(1, spec[i] > 190 ? '#ef4444' : '#38bdf8');
        ctx.fillStyle = g; ctx.fillRect(i * bw + 1, c.height - 16 - h, bw - 2, h);
      }
      ctx.fillStyle = '#94a3b8'; ctx.font = '11px sans-serif';
      ['0', '2 kHz', '4 kHz', '6 kHz', '8 kHz'].forEach((l, i) => ctx.fillText(l, 4 + (i * (c.width - 40)) / 4, c.height - 3));
      ctx.fillText(real ? 'CANLI MİKROFON FFT' : 'SİMÜLE FFT', c.width - 120, 14);
      const target: Scores = L.mic === 'ai' && L.frame ? L.frame.scores : simScores(L.scenario, t);
      (Object.keys(smooth) as DetectKind[]).forEach((k) => { smooth[k] += (target[k] - smooth[k]) * 0.15; });
      if (ts - lastBars > 100) { lastBars = ts; setScores({ ...smooth }); }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const decision = decideAnc(scores, s.examMode);
  const scenarios: { k: DetectKind; title: string; sub: string; cls: string }[] = [
    { k: 'rumble', title: '1) Düşük Frekanslı Uğultu', sub: '80–400 Hz • trafik / motor → ANC aktif', cls: 'btn-primary' },
    { k: 'highfreq', title: '2) Yüksek Frekanslı Ani Gürültü', sub: '> 1 kHz • korna → çift cam pasif baskın', cls: 'btn-amber' },
    { k: 'speech', title: '3) Dış Konuşma / Bahçe Sesi', sub: s.examMode ? '300–3000 Hz • Sınav Modu → maks. izolasyon' : '300–3000 Hz → kısmi sönümleme', cls: 'btn-teal' },
    { k: 'siren', title: '4) Ambulans Sireni', sub: '650–1500 Hz tarama → otomatik BYPASS', cls: 'btn-danger' },
  ];

  return (
    <div className="space-y-5">
      <div className="grid xl:grid-cols-3 gap-5">
        <div className="card p-4 xl:col-span-2">
          <div className="flex justify-between items-center mb-2">
            <div className="font-semibold">Canlı FFT Frekans Spektrumu</div>
            {s.micFrame && <div className="text-sm text-slate-600">{s.micFrame.db.toFixed(0)} dB • <b>{s.micFrame.label}</b></div>}
          </div>
          <canvas ref={canvas} width={800} height={240} className="w-full rounded-lg" />
          <div className="mt-3 flex items-center gap-3 flex-wrap">
            <button className={`btn ${s.micMode === 'off' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => (s.micMode === 'off' ? s.startMic() : s.stopMic())}>
              {s.micMode === 'off' ? 'Mikrofonu Aç (MediaPipe YAMNet)' : 'Mikrofonu Kapat'}
            </button>
            <span className="text-xs text-slate-500">
              {s.micMode === 'ai' ? 'YAMNet canlı: sınıf → ANC Karar Motoru; siren → otomatik bypass.' : s.micMode === 'mic' ? 'Yalnızca dB/FFT (model yüklenemedi).' : 'Mikrofon kapalı: hazır senaryolar ile çalışır.'}
            </span>
          </div>
        </div>
        <div className="card p-4 space-y-3">
          <div className="font-semibold">Ses Sınıfı Olasılıkları</div>
          {(Object.keys(CLASS_LABELS) as DetectKind[]).map((k) => {
            const I = ICONS[k];
            return (
              <div key={k}>
                <div className="flex justify-between text-sm"><span className="flex items-center gap-1.5 font-medium"><I size={15} /> {CLASS_LABELS[k].title}</span><b>%{Math.round(scores[k] * 100)}</b></div>
                <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full ${BAR_COLOR[k]} transition-all`} style={{ width: `${Math.min(100, scores[k] * 100)}%` }} /></div>
                <div className="text-[10px] text-slate-400">{CLASS_LABELS[k].band} • YAMNet: {CLASS_LABELS[k].yamnet}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div className={`card p-4 border-2 ${ACTION_STYLE[decision.action]}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide opacity-70">Pencere ANC Karar Motoru</div>
            <div className="text-lg font-extrabold mt-0.5">{decision.title}</div>
            <div className="text-sm mt-1">{decision.detail}</div>
            <div className="text-xs mt-2 opacity-80">Güvenlik kilidi: {s.sirenActive ? <b className="text-red-600">BYPASS AKTİF</b> : 'pasif'} • Çalışma profili: <b>{s.examMode ? 'Sınav Modu (Maksimum İzolasyon)' : 'Normal Ders Modu'}</b></div>
          </div>
          <label className="flex items-center gap-2 cursor-pointer select-none bg-white/70 px-3 py-2 rounded-lg border border-slate-200">
            <span className="text-xs font-semibold text-slate-800">Sınav Modu (Dış konuşmayı da kes)</span>
            <input type="checkbox" className="sr-only peer" checked={s.examMode} onChange={(e) => s.setExamMode(e.target.checked)} />
            <span className="w-10 h-5 shrink-0 rounded-full bg-slate-300 peer-checked:bg-cobalt relative transition after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:bg-white after:rounded-full after:transition peer-checked:after:translate-x-5" />
          </label>
        </div>
      </div>

      <div className="card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="font-semibold">Tek Tıkla Canlı Demo Senaryoları</div>
          <label className="text-sm flex items-center gap-2">Hedef sensör:
            <select className="border border-slate-300 rounded-md px-2 py-1 text-sm" value={s.selectedId} onChange={(e) => s.setSelectedId(e.target.value)}>
              {SENSORS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
        </div>
        <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-3">
          {scenarios.map((x) => (
            <button key={x.k} onClick={() => s.runScenario(x.k)} className={`btn ${x.cls} !flex-col !items-start !text-left !py-3`}>
              <span>{x.title}</span><span className="text-xs font-normal opacity-90">{x.sub}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="card p-4 overflow-auto">
        <div className="font-semibold mb-2">Sınıflandırma → ANC Karar Kuralları</div>
        <table className="w-full text-sm min-w-[640px]">
          <thead><tr className="bg-navy text-white text-left">{['Algılanan Ses', 'Frekans', 'ANC Kararı'].map((h) => <th key={h} className="p-2.5 font-semibold">{h}</th>)}</tr></thead>
          <tbody>
            {[
              ['Düşük Frekanslı Sürekli Uğultu', '80–400 Hz', 'ANC Aktif (Yüksek Sönümleme)'],
              ['Yüksek Frekanslı Ani Gürültü', '> 1 kHz', 'Çift Cam / Cephe Pasif Yalıtımı Baskın (ANC Sınırı)'],
              ['Dış Konuşma / Bahçe / Koridor', '300–3000 Hz', s.examMode ? 'MAKSİMUM İZOLASYON (Sınav Modu — dış konuşma bastırılır)' : 'Kısmi Sönümleme (Normal Mod)'],
              ['Acil Durum Sireni (Ambulans / İtfaiye / Polis)', '650–1500 Hz tarama', 'OTOMATİK BYPASS (Şeffaf Mod)'],
            ].map((r, i) => (
              <tr key={r[0]} className={`border-b border-slate-200 ${i % 2 ? 'bg-slate-50' : ''}`}>{r.map((c) => <td key={c} className="p-2.5">{c}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
