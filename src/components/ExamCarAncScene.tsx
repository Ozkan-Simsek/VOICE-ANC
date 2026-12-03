import { useCallback, useEffect, useRef, useState } from 'react';
import { Car, Info, Play, ShieldCheck, ShieldOff, Volume2, VolumeX, X } from 'lucide-react';
import type { AncParams, AncResult } from '../utils/ancApi';
import { cx } from './ui';

export type WaveKey = 'incoming' | 'anti' | 'result';

interface Props {
  result: AncResult | null;
  params: AncParams;
  onToggleAnc: (enabled: boolean) => void;
}

function buildSinePath(
  x0: number,
  x1: number,
  cy: number,
  amp: number,
  k: number,
  phase: number,
  extraPhase = 0,
  step = 4,
): string {
  let d = '';
  for (let x = x0; x <= x1; x += step) {
    const y = cy - Math.sin((x - x0) * k - phase + extraPhase) * amp;
    d += x === x0 ? `M ${x} ${y.toFixed(1)}` : ` L ${x} ${y.toFixed(1)}`;
  }
  return d;
}

export default function ExamCarAncScene({ result, params, onToggleAnc }: Props) {
  const [selectedWave, setSelectedWave] = useState<WaveKey | null>(null);
  const [soundOn, setSoundOn] = useState(false);
  const [stage, setStage] = useState<'ready' | 'driving' | 'honking' | 'cancelled'>('cancelled');
  const [runToken, setRunToken] = useState(0);

  const ancOn = params.mode === 'hybrid' || params.mode === 'feedforward_fxlms';
  const sirenBypass = Boolean(result?.bypass.bypass_triggered);
  const effectiveAnc = ancOn && !sirenBypass;

  // 60 FPS animasyon referansları (React re-render tetiklemez)
  const containerRef = useRef<HTMLDivElement>(null);
  const visibleRef = useRef(true);
  const carRef = useRef<SVGGElement>(null);
  const hornBurstRef = useRef<SVGGElement>(null);
  const sensorRingRef = useRef<SVGCircleElement>(null);
  const inWaveRef = useRef<SVGPathElement>(null);
  const antiWaveRef = useRef<SVGPathElement>(null);
  const resWaveRef = useRef<SVGPathElement>(null);
  const resGhostInRef = useRef<SVGPathElement>(null);
  const resGhostAntiRef = useRef<SVGPathElement>(null);

  const liveRef = useRef({ effectiveAnc, ancOn, sirenBypass, params, result, stage });
  liveRef.current = { effectiveAnc, ancOn, sirenBypass, params, result, stage };

  const timelineRef = useRef({ active: false, startedAt: 0 });

  // Web Audio kısa korna demosu
  const audioRef = useRef<{ ctx: AudioContext; gain: GainNode; stopTimer: number } | null>(null);
  const stopAudio = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    window.clearTimeout(a.stopTimer);
    try {
      a.gain.gain.setTargetAtTime(0, a.ctx.currentTime, 0.04);
    } catch { /* kapatılıyor */ }
    const ctx = a.ctx;
    window.setTimeout(() => void ctx.close().catch(() => undefined), 150);
    audioRef.current = null;
  }, []);

  const calcAudioGain = useCallback((effAnc: boolean, phaseDeg: number) => {
    if (!effAnc) return 0.16;
    const phi = (phaseDeg * Math.PI) / 180;
    const mult = 2 * Math.abs(Math.cos((Math.PI + phi) / 2));
    return Math.min(0.24, Math.max(0.015, 0.16 * (0.1 + 0.9 * (mult / 2))));
  }, []);

  const playHornDemo = useCallback(() => {
    stopAudio();
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const gain = ctx.createGain();
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 1400;

    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'sawtooth';
    o1.frequency.value = 415;
    o2.frequency.value = 523;

    const target = calcAudioGain(liveRef.current.effectiveAnc, liveRef.current.params.phase_error_deg);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(target, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(target, ctx.currentTime + 1.55);
    gain.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 1.85);

    o1.connect(filt);
    o2.connect(filt);
    filt.connect(gain);
    gain.connect(ctx.destination);
    o1.start();
    o2.start();
    o1.stop(ctx.currentTime + 1.9);
    o2.stop(ctx.currentTime + 1.9);

    const stopTimer = window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
      if (audioRef.current?.ctx === ctx) audioRef.current = null;
    }, 2000);
    audioRef.current = { ctx, gain, stopTimer };
  }, [calcAudioGain, stopAudio]);

  // Çalarken ANC veya faz değişirse ses şiddetini anlık güncelle
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const target = calcAudioGain(effectiveAnc, params.phase_error_deg);
    try {
      a.gain.gain.setTargetAtTime(target, a.ctx.currentTime, 0.05);
    } catch { /* yoksay */ }
  }, [effectiveAnc, params.phase_error_deg, calcAudioGain]);

  useEffect(() => () => stopAudio(), [stopAudio]);

  // ESC ile formül kartını kapat
  useEffect(() => {
    if (!selectedWave) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSelectedWave(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedWave]);

  // "Araba Gelsin ve Kornaya Bassın" hikâye akışı
  const triggerCarStory = () => {
    timelineRef.current = { active: true, startedAt: performance.now() };
    setStage('driving');
    setRunToken((n) => n + 1);
  };

  useEffect(() => {
    if (runToken === 0) return;
    const t1 = window.setTimeout(() => {
      setStage('honking');
      if (soundOn) playHornDemo();
    }, 1150);
    const t2 = window.setTimeout(() => {
      setStage('cancelled');
    }, 2100);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runToken]);

  // Görünüm dışına çıkınca SVG animasyonunu duraklat (kaydırmada performans & GPU koruması)
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver((entries) => {
      visibleRef.current = entries[0]?.isIntersecting ?? true;
    }, { threshold: 0.01 });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // 60 FPS SVG dalga + araba hareket döngüsü
  useEffect(() => {
    let raf = 0;
    let phase = 0;
    let last = performance.now();

    const tick = (ts: number) => {
      if (!visibleRef.current) {
        last = ts;
        raf = requestAnimationFrame(tick);
        return;
      }
      const dt = Math.min(0.05, (ts - last) / 1000);
      last = ts;
      phase += dt * 6.5;

      const { effectiveAnc: effAnc, params: p, result: r } = liveRef.current;
      const domFreq = r?.dominant_freq_hz ?? 180;
      const k = 0.032 + (Math.log2(Math.max(60, Math.min(3500, domFreq)) / 60) / Math.log2(3500 / 60)) * 0.065;

      // Araba konumu (hikâye akışı)
      let carX = 52;
      let waveProgress = 1;
      let honkScale = 1;
      if (timelineRef.current.active) {
        const el = (ts - timelineRef.current.startedAt) / 1000;
        if (el < 1.15) {
          const u = el / 1.15;
          const ease = 1 - Math.pow(1 - u, 3);
          carX = -160 + (52 - -160) * ease;
          waveProgress = 0;
          honkScale = 0;
        } else if (el < 2.2) {
          carX = 52;
          waveProgress = Math.min(1, (el - 1.15) / 0.85);
          honkScale = 0.92 + 0.16 * Math.sin(el * 24);
        } else {
          carX = 52;
          waveProgress = 1;
          honkScale = 0.96 + 0.06 * Math.sin(ts / 220);
          timelineRef.current.active = false;
        }
      } else {
        honkScale = 0.96 + 0.05 * Math.sin(ts / 260);
      }

      if (carRef.current) carRef.current.setAttribute('transform', `translate(${carX.toFixed(1)}, 0)`);
      if (hornBurstRef.current) {
        hornBurstRef.current.setAttribute('opacity', waveProgress > 0.02 ? '1' : '0');
        hornBurstRef.current.setAttribute('transform', `translate(232, 286) scale(${honkScale.toFixed(2)})`);
      }

      // Sensör nabzı
      if (sensorRingRef.current) {
        const rad = 9 + ((phase * 2.2) % 13);
        sensorRingRef.current.setAttribute('r', rad.toFixed(1));
        sensorRingRef.current.setAttribute('opacity', waveProgress > 0.35 ? (1 - (rad - 9) / 13).toFixed(2) : '0');
      }

      const waveY = 192;
      const inAmp = 24 * waveProgress;
      const phiRad = (p.phase_error_deg * Math.PI) / 180;
      const delayShift = (p.delay_ms / 5) * (Math.PI * 0.65);
      const totalPhi = phiRad + delayShift;
      const mult = 2 * Math.abs(Math.cos((Math.PI + totalPhi) / 2));

      // 1. Gelen mavi dalga (x: 164 -> 346)
      if (inWaveRef.current) {
        const xEnd = 164 + (346 - 164) * Math.min(1, waveProgress * 1.6);
        inWaveRef.current.setAttribute('d', waveProgress > 0.02 ? buildSinePath(164, xEnd, waveY, inAmp, k, phase) : '');
      }

      // 2. Karşı turkuaz dalga (x: 488 -> 670)
      const antiProg = Math.max(0, Math.min(1, (waveProgress - 0.35) / 0.65));
      if (antiWaveRef.current) {
        if (effAnc && antiProg > 0.02) {
          const xEnd = 488 + (670 - 488) * antiProg;
          antiWaveRef.current.setAttribute('d', buildSinePath(488, xEnd, waveY, 24 * antiProg, k, phase, Math.PI + totalPhi));
        } else {
          antiWaveRef.current.setAttribute('d', '');
        }
      }

      // 3. Sınıf içi sonuç dalgası (x: 706 -> 970)
      const resProg = Math.max(0, Math.min(1, (waveProgress - 0.5) / 0.5));
      if (resWaveRef.current && resGhostInRef.current && resGhostAntiRef.current) {
        if (resProg > 0.02) {
          const xEnd = 706 + (970 - 706) * resProg;
          const ghostAmp = 22 * resProg;
          resGhostInRef.current.setAttribute('d', buildSinePath(706, xEnd, waveY, ghostAmp, k, phase));
          resGhostAntiRef.current.setAttribute(
            'd',
            effAnc ? buildSinePath(706, xEnd, waveY, ghostAmp, k, phase, Math.PI + totalPhi) : '',
          );
          const resAmp = effAnc ? Math.max(1.8, Math.min(26, ghostAmp * mult)) : ghostAmp * 1.08;
          const resPhase = effAnc ? (Math.PI + totalPhi) / 2 : 0;
          resWaveRef.current.setAttribute('d', buildSinePath(706, xEnd, waveY, resAmp, k, phase, resPhase));
        } else {
          resWaveRef.current.setAttribute('d', '');
          resGhostInRef.current.setAttribute('d', '');
          resGhostAntiRef.current.setAttribute('d', '');
        }
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Canlı fizik değerleri (formül kartı için)
  const domFreq = result?.dominant_freq_hz ?? 180;
  const lambdaM = 343 / Math.max(1, domFreq);
  const phiRad = (params.phase_error_deg * Math.PI) / 180;
  const ampMult = 2 * Math.abs(Math.cos((Math.PI + phiRad) / 2));
  const constructive = effectiveAnc && (params.phase_error_deg >= 110 || params.delay_ms >= 2.5);
  const totalDb = result?.reduction_db.total_vs_original ?? 0;
  const ancOnlyDb = result?.reduction_db.anc_only_vs_passive ?? 0;
  const origDb = result?.levels_dbfs.original ?? -20;
  const outDb = result?.levels_dbfs.cancelled ?? -20;

  const resStroke = !effectiveAnc || constructive ? '#dc2626' : '#16a34a';
  const classroomBadge = sirenBypass
    ? { text: 'Acil Durum Siren Bypass — Şeffaf Mod', bg: '#fef2f2', border: '#ef4444', fg: '#b91c1c' }
    : !effectiveAnc
      ? { text: 'Sınıf İçi: Gürültüye Maruz', bg: '#fef2f2', border: '#dc2626', fg: '#991b1b' }
      : constructive
        ? { text: 'Sınıf İçi: Yapıcı Girişim (Faz Sapması!)', bg: '#fef2f2', border: '#dc2626', fg: '#991b1b' }
        : { text: 'Sınıf İçi: Sönümlendi (Sınav Ortamı Korundu)', bg: '#ecfdf5', border: '#16a34a', fg: '#166534' };

  const sensorDetected = stage !== 'driving';

  return (
    <div ref={containerRef} className="card relative space-y-4 p-4 sm:p-5">
      {/* Üst Başlık ve Hızlı Kontroller */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-line bg-sunken text-cobalt"><Car size={18} aria-hidden /></span>
          <div className="min-w-0">
            <div className="eyebrow mb-0.5">İnteraktif Canlandırma</div>
            <h2 className="text-[15px] font-bold leading-snug text-ink">Sınav Esnasında Araba &amp; Korna</h2>
            <p className="mt-0.5 max-w-[60ch] text-[13px] leading-relaxed text-ink-3">
              Araba pencere önüne gelip kornaya bastığında ANC'nin karşı dalga üretip sınıfı nasıl koruduğunu izleyin. Dalgalara tıklayarak fizik formülünü açın.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-primary" onClick={triggerCarStory}>
            <Play size={15} /> Araba Gelsin
          </button>

          <button
            onClick={() => onToggleAnc(!ancOn)}
            role="switch"
            aria-checked={ancOn}
            className={cx('btn', ancOn ? 'btn-teal' : 'btn-ghost')}
            title="Simülatör modunu Hibrit ANC ↔ Kapalı arasında değiştirir"
          >
            {ancOn ? <><ShieldCheck size={16} /> ANC Açık</> : <><ShieldOff size={16} className="text-danger" /> ANC Kapalı</>}
          </button>

          <button
            onClick={() => {
              const next = !soundOn;
              setSoundOn(next);
              if (!next) stopAudio();
            }}
            aria-pressed={soundOn}
            aria-label={soundOn ? 'Animasyon korna sesini kapat' : 'Animasyon korna sesini aç'}
            className={cx('btn btn-icon', soundOn ? 'btn-amber' : 'btn-ghost')}
            title={soundOn ? 'Animasyon korna sesini kapat' : 'Animasyonla kısa korna + sönümleme sesi çal'}
          >
            {soundOn ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
        </div>
      </div>

      {/* İnteraktif Vektör Sahne (SVG — 60 FPS, çakışmasız bölgeler) */}
      <div className="select-none overflow-hidden rounded-xl border border-line" style={{ background: 'var(--scene-frame)' }}>
        <svg viewBox="0 0 1000 420" className="w-full h-auto block" role="img" aria-label="Sınav sınıfı pencere ANC canlandırması">
          <defs>
            <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: 'var(--scene-sky-top)' }} />
              <stop offset="100%" style={{ stopColor: 'var(--scene-sky-bottom)' }} />
            </linearGradient>
            <linearGradient id="roomGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: 'var(--scene-room-top)' }} />
              <stop offset="100%" style={{ stopColor: 'var(--scene-room-bottom)' }} />
            </linearGradient>
            <linearGradient id="glassGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#bae6fd" stopOpacity="0.7" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.28" />
            </linearGradient>
          </defs>

          {/* ================= 1. ARKA PLANLAR ================= */}
          {/* Sol: Gökyüzü, kaldırım, asfalt yol */}
          <rect x="0" y="0" width="380" height="304" fill="url(#skyGrad)" />
          <rect x="0" y="304" width="380" height="14" fill="#cbd5e1" />
          <rect x="0" y="318" width="380" height="102" fill="#334155" />
          {[20, 96, 172, 248, 324].map((x) => (
            <rect key={x} x={x} y="374" width="44" height="6" rx="3" fill="#e2e8f0" opacity="0.65" />
          ))}

          {/* Sağ: Sınav sınıfı içi & zemin */}
          <rect x="436" y="0" width="564" height="362" fill="url(#roomGrad)" />
          <rect x="436" y="362" width="564" height="58" style={{ fill: 'var(--scene-floor)' }} />
          <line x1="436" y1="362" x2="1000" y2="362" stroke="#cbd5e1" strokeWidth="2" />

          {/* ================= 2. ÜST DURUM ŞERİDİ (y: 14–40) ================= */}
          <rect x="16" y="14" width="156" height="26" rx="13" fill="#1e3a8a" />
          <text x="94" y="31" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="700">OKUL ÖNÜ / CADDE</text>

          {/* Sensör durum rozeti (üst şeritte, aşağı mikrofona çizgiyle bağlı) */}
          <rect x="206" y="14" width="166" height="26" rx="13" fill={sensorDetected ? '#1d4ed8' : '#475569'} />
          <text x="289" y="31" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontWeight="700">
            {sensorDetected ? '● Gürültü Tespit Edildi' : '○ Sensör Beklemede'}
          </text>
          <path d="M 358 40 L 358 68 L 368 84" fill="none" stroke={sensorDetected ? '#2563eb' : '#64748b'} strokeWidth="1.6" strokeDasharray="3 3" />

          {/* Sınıf içi durum rozeti (sağ üst) */}
          <rect x="610" y="14" width="374" height="26" rx="13" fill={classroomBadge.bg} stroke={classroomBadge.border} strokeWidth="1.8" />
          <text x="797" y="31" textAnchor="middle" fill={classroomBadge.fg} fontSize="11.5" fontWeight="800">
            {classroomBadge.text}
          </text>

          {/* ================= 3. ÜST MİMARİ BANDI (y: 52–108, dalgaların üstü) ================= */}
          {/* Yazı Tahtası (sağ üst, dalga koridorunun tamamen üstünde) */}
          <rect x="786" y="52" width="194" height="56" rx="7" fill="#0f172a" stroke="#64748b" strokeWidth="2.5" />
          <text x="883" y="76" textAnchor="middle" fill="#f8fafc" fontSize="12" fontWeight="800">SINAV VAR</text>
          <text x="883" y="95" textAnchor="middle" fill="#94a3b8" fontSize="10">Sessiz Çalışma Ortamı</text>

          {/* ANC Hoparlör üst etiketi (dalga koridorunun üstünde, aşağı hoparlöre bağlı) */}
          <rect x="444" y="62" width="114" height="24" rx="12" fill={effectiveAnc ? '#0f766e' : '#64748b'} />
          <text x="501" y="78" textAnchor="middle" fill="#ffffff" fontSize="10" fontWeight="800">ANC HOPARLÖR</text>
          <path d="M 453 86 L 453 148" fill="none" stroke={effectiveAnc ? '#0d9488' : '#94a3b8'} strokeWidth="2" strokeDasharray="4 3" />

          {/* ================= 4. ORTA BÖLGE: DUVAR, ÇİFT CAM, MİKROFON, HOPARLÖR ================= */}
          {/* Üst & alt duvar */}
          <rect x="380" y="0" width="56" height="76" fill="#64748b" />
          <rect x="380" y="264" width="56" height="156" fill="#64748b" />
          {/* Çift cam pencere */}
          <rect x="388" y="76" width="40" height="188" fill="url(#glassGrad)" stroke="#0284c7" strokeWidth="2.5" />
          <line x1="408" y1="76" x2="408" y2="264" stroke="#0284c7" strokeWidth="1.2" strokeDasharray="4 4" />
          {/* Duvar üstünde pencere etiketi (geniş rozet, taşma yok) */}
          <rect x="372" y="276" width="72" height="22" rx="6" fill="#1e293b" />
          <text x="408" y="291" textAnchor="middle" fill="#f8fafc" fontSize="10" fontWeight="700">ÇİFT CAM</text>

          {/* Dış cephe referans mikrofonu */}
          <circle ref={sensorRingRef} cx="368" cy="96" r="12" fill="none" stroke="#2563eb" strokeWidth="2" />
          <circle cx="368" cy="96" r="8" fill={sensorDetected ? '#1d4ed8' : '#64748b'} stroke="#ffffff" strokeWidth="2" />
          {/* Sensör -> Hoparlör bağlantı hattı */}
          <path d="M 376 96 L 453 96 L 453 148" fill="none" stroke={effectiveAnc ? '#0d9488' : '#94a3b8'} strokeWidth="2" strokeDasharray="4 3" />

          {/* İç pencere ANC hoparlörü */}
          <rect x="442" y="148" width="22" height="84" rx="5" fill={effectiveAnc ? '#0f766e' : '#475569'} stroke={effectiveAnc ? '#14b8a6' : '#94a3b8'} strokeWidth="2" />
          {[166, 190, 214].map((cy) => (
            <circle key={cy} cx="453" cy={cy} r="5.5" fill={effectiveAnc ? '#5eead4' : '#94a3b8'} />
          ))}

          {/* ================= 5. TIKLANABİLİR DALGA KORİDORU (y: 124–236) ================= */}

          {/* DALGA 1: Gelen Dış Gürültü (Mavi) */}
          <g
            className="cursor-pointer group outline-none"
            onClick={() => setSelectedWave('incoming')}
            role="button"
            tabIndex={0}
            aria-label="Gelen ses dalgası formülünü göster"
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setSelectedWave('incoming'); }}
          >
            <rect
              x="154" y="124" width="202" height="112" rx="12"
              style={{ fill: selectedWave === 'incoming' ? 'rgba(37, 99, 235, 0.16)' : 'var(--scene-panel)' }}
              stroke={selectedWave === 'incoming' ? '#1d4ed8' : 'rgba(37, 99, 235, 0.4)'}
              strokeWidth={selectedWave === 'incoming' ? '2.2' : '1.4'}
              strokeDasharray="5 3"
              className="transition group-hover:stroke-blue-700"
            />
            <rect x="164" y="132" width="182" height="22" rx="11" fill="#eff6ff" stroke="#93c5fd" />
            <text x="255" y="147" textAnchor="middle" fill="#1e40af" fontSize="10.5" fontWeight="700">Gelen Dalga • Formül</text>
            <line x1="164" y1="192" x2="346" y2="192" stroke="#bfdbfe" strokeWidth="1" strokeDasharray="3 3" />
            <path ref={inWaveRef} fill="none" stroke="#1d4ed8" strokeWidth="3.2" strokeLinecap="round" />
          </g>

          {/* DALGA 2: ANC Karşı Dalgası (Turkuaz) */}
          <g
            className="cursor-pointer group outline-none"
            onClick={() => setSelectedWave('anti')}
            role="button"
            tabIndex={0}
            aria-label="ANC karşı dalga formülünü göster"
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setSelectedWave('anti'); }}
          >
            <rect
              x="478" y="124" width="202" height="112" rx="12"
              style={{ fill: selectedWave === 'anti' ? 'rgba(13, 148, 136, 0.16)' : 'var(--scene-panel)' }}
              stroke={selectedWave === 'anti' ? '#0d9488' : 'rgba(13, 148, 136, 0.42)'}
              strokeWidth={selectedWave === 'anti' ? '2.2' : '1.4'}
              strokeDasharray="5 3"
              className="transition group-hover:stroke-teal-700"
            />
            <rect x="488" y="132" width="182" height="22" rx="11" fill="#f0fdfa" stroke="#5eead4" />
            <text x="579" y="147" textAnchor="middle" fill="#0f766e" fontSize="10.5" fontWeight="700">Karşı Dalga (180°) • Formül</text>
            <line x1="488" y1="192" x2="670" y2="192" stroke="#ccfbf1" strokeWidth="1" strokeDasharray="3 3" />
            <path ref={antiWaveRef} fill="none" stroke="#0d9488" strokeWidth="3.2" strokeLinecap="round" />
            {!effectiveAnc && (
              <text x="579" y="196" textAnchor="middle" style={{ fill: 'var(--scene-label)' }} fontSize="11.5" fontWeight="700">
                {sirenBypass ? 'Siren Bypass (Kapalı)' : 'Karşı Dalga Kapalı'}
              </text>
            )}
          </g>

          {/* DALGA 3: Sınıf İçi Sonuç / Sönümlenmiş Dalga (Yeşil / Kırmızı) */}
          <g
            className="cursor-pointer group outline-none"
            onClick={() => setSelectedWave('result')}
            role="button"
            tabIndex={0}
            aria-label="Yıkıcı girişim ve sönümleme formülünü göster"
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setSelectedWave('result'); }}
          >
            <rect
              x="696" y="124" width="286" height="112" rx="12"
              style={{ fill: selectedWave === 'result' ? (effectiveAnc && !constructive ? 'rgba(22, 163, 74, 0.16)' : 'rgba(220, 38, 38, 0.16)') : 'var(--scene-panel)' }}
              stroke={selectedWave === 'result' ? resStroke : 'rgba(100, 116, 139, 0.4)'}
              strokeWidth={selectedWave === 'result' ? '2.2' : '1.4'}
              strokeDasharray="5 3"
              className="transition"
            />
            <rect x="726" y="132" width="226" height="22" rx="11" fill={effectiveAnc && !constructive ? '#ecfdf5' : '#fef2f2'} stroke={resStroke} />
            <text x="839" y="147" textAnchor="middle" fill={effectiveAnc && !constructive ? '#166534' : '#991b1b'} fontSize="10.5" fontWeight="700">
              {effectiveAnc && !constructive ? 'Sönümlenmiş Dalga • Formül' : 'Sınıf İçi Dalga • Formül'}
            </text>
            <line x1="706" y1="192" x2="970" y2="192" stroke="#cbd5e1" strokeWidth="1" strokeDasharray="3 3" />
            <path ref={resGhostInRef} fill="none" stroke="#3b82f6" strokeWidth="1.2" opacity="0.28" />
            <path ref={resGhostAntiRef} fill="none" stroke="#14b8a6" strokeWidth="1.2" opacity="0.28" />
            <path ref={resWaveRef} fill="none" stroke={resStroke} strokeWidth="3.6" strokeLinecap="round" />
          </g>

          {/* ================= 6. ALT SAHNE: ARABA, KORNA VE ÖĞRENCİLER (y: 268–405) ================= */}
          {/* Hareketli Araba (y: 294–368, dalga kutusunun tamamen altında) */}
          <g ref={carRef} transform="translate(52, 0)">
            <ellipse cx="72" cy="358" rx="74" ry="8" fill="#0f172a" opacity="0.34" />
            <path d="M 8 332 L 18 304 Q 24 294 42 294 L 98 294 Q 114 294 126 310 L 140 318 Q 148 322 148 332 L 148 346 Q 148 351 141 351 L 6 351 Q 0 351 0 344 L 0 338 Q 0 332 8 332 Z" fill="#1d4ed8" stroke="#1e3a8a" strokeWidth="2" />
            <path d="M 26 318 L 34 301 L 68 301 L 68 318 Z" fill="#bfdbfe" />
            <path d="M 74 318 L 74 301 L 102 301 L 118 318 Z" fill="#bfdbfe" />
            <rect x="139" y="326" width="8" height="10" rx="2" fill="#fde047" />
            <rect x="2" y="326" width="6" height="10" rx="2" fill="#ef4444" />
            <circle cx="34" cy="350" r="15" fill="#0f172a" />
            <circle cx="34" cy="350" r="6.5" fill="#94a3b8" />
            <circle cx="112" cy="350" r="15" fill="#0f172a" />
            <circle cx="112" cy="350" r="6.5" fill="#94a3b8" />
          </g>

          {/* Korna rozeti (arabanın önünde, dalga 1'in altında) */}
          <g ref={hornBurstRef} transform="translate(232, 286)">
            <rect x="-34" y="-13" width="68" height="26" rx="13" fill="#f59e0b" stroke="#b45309" strokeWidth="1.5" />
            <text x="0" y="4" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="800">BİİP!</text>
          </g>
          {/* Kornadan Dalga 1'e ses yönü çizgisi */}
          <path d="M 232 271 Q 238 252 252 240" fill="none" stroke="#3b82f6" strokeWidth="1.6" strokeDasharray="3 3" />

          {/* Sınav Çözen Öğrenci Siluetleri & Sıralar (y: 284–370, dalga kutularının tamamen altında) */}
          {[
            { x: 560, id: 1 },
            { x: 775, id: 2 },
          ].map((st) => (
            <g key={st.id} transform={`translate(${st.x}, 284)`}>
              <circle cx="52" cy="14" r="14" fill="#334155" />
              <path d="M 32 66 Q 34 34 52 34 Q 70 34 74 66 Z" fill="#475569" />
              <rect x="0" y="58" width="104" height="11" rx="3" fill="#b45309" />
              <rect x="10" y="69" width="6" height="28" fill="#78350f" />
              <rect x="88" y="69" width="6" height="28" fill="#78350f" />
              <rect x="28" y="53" width="34" height="5" rx="1" fill="#ffffff" stroke="#cbd5e1" />
              {(!effectiveAnc || constructive) && (
                <g transform="translate(74, 2)">
                  <circle cx="8" cy="8" r="10" fill="#fee2e2" stroke="#dc2626" strokeWidth="1.5" />
                  <text x="8" y="13" textAnchor="middle" fill="#dc2626" fontSize="13" fontWeight="900">!</text>
                </g>
              )}
            </g>
          ))}

          {/* Alt zemin etiketi */}
          <text x="718" y="400" textAnchor="middle" style={{ fill: 'var(--scene-label)' }} fontSize="11" fontWeight="700">
            Sınav Sınıfı — Öğrenci Sıraları (Kulaklıksız Sessiz Alan)
          </text>
        </svg>
      </div>

      {/* Alt Kısa İpucu */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2 text-xs leading-relaxed text-ink-3">
          <Info size={14} className="mt-0.5 shrink-0 text-cobalt" aria-hidden />
          <span>Sahnedeki dalgalara tıklayın ya da aşağıdaki formül kısayollarını kullanın.</span>
        </div>
        <div className="flex flex-wrap gap-1.5" aria-label="Formül kısayolları">
          {([
            { k: 'incoming', label: 'Gelen Dalga', color: 'var(--c-cobalt)' },
            { k: 'anti', label: 'Karşı Dalga', color: 'var(--c-accent)' },
            { k: 'result', label: 'Sönümleme', color: 'var(--c-ok)' },
          ] as const).map((b) => (
            <button key={b.k} onClick={() => setSelectedWave(b.k)} className="inline-flex min-h-[36px] items-center gap-2 rounded-lg border border-line bg-card px-3 text-xs font-semibold text-ink-2 transition hover:bg-sunken hover:text-ink">
              <span className="h-2 w-2 rounded-full" style={{ background: b.color }} aria-hidden />
              {b.label} formülü
            </button>
          ))}
        </div>
      </div>

      {/* TIKLANABİLİR DALGA FORMÜLÜ AÇILIR KARTI (MODAL) */}
      {selectedWave && (
        <div
          className="fixed inset-0 z-[2500] flex items-center justify-center bg-[#020617]/55 p-4 backdrop-blur-[2px]" role="presentation"
          onClick={() => setSelectedWave(null)}
        >
          <div
            className="card max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto p-5 shadow-2xl" role="dialog" aria-modal="true" aria-label="Dalga formülü"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Başlık & Dalga Geçiş Sekmeleri */}
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className={`inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full mb-1 ${
                  selectedWave === 'incoming' ? 'bg-cobalt-soft text-cobalt-ink' : selectedWave === 'anti' ? 'bg-accent-soft text-accent-ink' : 'bg-ok-soft text-ok-ink'
                }`}>
                  {selectedWave === 'incoming' ? '1. DALGA • DIŞ ORTAM' : selectedWave === 'anti' ? '2. DALGA • PENCERE ANC' : '3. DALGA • SINIF İÇİ SONUÇ'}
                </span>
                <h3 className="text-lg font-bold text-ink">
                  {selectedWave === 'incoming' && 'Gelen Dış Gürültü Dalgası'}
                  {selectedWave === 'anti' && 'ANC Karşı Dalgası (180° Ters Faz)'}
                  {selectedWave === 'result' && 'Yıkıcı Girişim (Sönümleme) Formülü'}
                </h3>
              </div>
              <button onClick={() => setSelectedWave(null)} className="btn btn-quiet btn-icon" aria-label="Kapat" autoFocus>
                <X size={18} />
              </button>
            </div>

            {/* Hızlı dalga geçiş butonları */}
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-sunken p-1 text-xs font-semibold" role="tablist">
              <button onClick={() => setSelectedWave('incoming')} className={`min-h-[36px] rounded-lg transition ${selectedWave === 'incoming' ? 'bg-card text-cobalt-ink shadow-sm' : 'text-ink-3 hover:text-ink'}`}>Gelen Dalga</button>
              <button onClick={() => setSelectedWave('anti')} className={`min-h-[36px] rounded-lg transition ${selectedWave === 'anti' ? 'bg-card text-accent-ink shadow-sm' : 'text-ink-3 hover:text-ink'}`}>Karşı Dalga</button>
              <button onClick={() => setSelectedWave('result')} className={`min-h-[36px] rounded-lg transition ${selectedWave === 'result' ? 'bg-card text-ok-ink shadow-sm' : 'text-ink-3 hover:text-ink'}`}>Sönümleme</button>
            </div>

            {/* 1. GELEN DALGA İÇERİĞİ */}
            {selectedWave === 'incoming' && (
              <div className="space-y-3 text-sm text-ink-2">
                <div className="font-mono text-xs sm:text-sm bg-cobalt-soft border border-cobalt/25 rounded-xl p-3.5 space-y-1.5 text-ink">
                  <div><b>y<sub>gelen</sub>(t)</b> = A · sin(2π · f · t)</div>
                  <div><b>λ</b> = v / f &nbsp;&nbsp;(v = 343 m/s)</div>
                </div>
                <p className="leading-relaxed">
                  Okul önünden geçen arabanın kornasından çıkan ses dalgası havada <b>343 m/s</b> hızla yayılarak sınıf penceresine ulaşır.
                  Frekans (<b>f</b>) yükseldikçe dalga boyu (<b>λ</b>) kısalır.
                </p>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-lg bg-sunken border border-line p-2.5">
                    <div className="text-ink-3">Baskın Frekans (f)</div>
                    <div className="num text-base font-semibold text-ink">{domFreq.toFixed(0)} Hz</div>
                  </div>
                  <div className="rounded-lg bg-sunken border border-line p-2.5">
                    <div className="text-ink-3">Dalga Boyu (λ)</div>
                    <div className="num text-base font-semibold text-ink">{lambdaM.toFixed(2)} m</div>
                  </div>
                  <div className="rounded-lg bg-sunken border border-line p-2.5">
                    <div className="text-ink-3">Dış Ortam Seviyesi</div>
                    <div className="num text-base font-semibold text-cobalt">{origDb.toFixed(1)} dBFS</div>
                  </div>
                </div>
              </div>
            )}

            {/* 2. KARŞI DALGA İÇERİĞİ */}
            {selectedWave === 'anti' && (
              <div className="space-y-3 text-sm text-ink-2">
                <div className="font-mono text-xs sm:text-sm bg-accent-soft border border-accent/25 rounded-xl p-3.5 text-ink overflow-x-auto">
                  <div><b>y<sub>karşı</sub>(t)</b> = A · sin(2π · f · t + π + Δφ) = −A · sin(2π · f · t + Δφ)</div>
                </div>
                <p className="leading-relaxed">
                  Pencere dışındaki referans mikrofon gelen sesi yakalar; DSP ünitesi aynı genlikte (<b>A</b>) ancak tam ters fazda
                  (<b>π = 180°</b>) bir karşı dalga hesaplayıp pencere hoparlöründen yayınlar. İdeal durumda <b>Δφ = 0°</b> olduğunda
                  tepe ile çukur tam çakışır.
                </p>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-lg bg-sunken border border-line p-2.5">
                    <div className="text-ink-3">ANC Durumu</div>
                    <div className={`num text-base font-semibold ${effectiveAnc ? 'text-accent' : 'text-danger'}`}>
                      {sirenBypass ? 'Siren Bypass' : effectiveAnc ? 'Aktif (180°)' : 'Kapalı'}
                    </div>
                  </div>
                  <div className="rounded-lg bg-sunken border border-line p-2.5">
                    <div className="text-ink-3">Faz Sapması (Δφ)</div>
                    <div className="num text-base font-semibold text-ink">{params.phase_error_deg}°</div>
                  </div>
                  <div className="rounded-lg bg-sunken border border-line p-2.5">
                    <div className="text-ink-3">Sistem Gecikmesi</div>
                    <div className="num text-base font-semibold text-ink">{params.delay_ms.toFixed(1)} ms</div>
                  </div>
                </div>
              </div>
            )}

            {/* 3. SÖNÜMLEME / YIKICI GİRİŞİM İÇERİĞİ */}
            {selectedWave === 'result' && (
              <div className="space-y-3 text-sm text-ink-2">
                <div className="font-mono text-xs sm:text-sm bg-ok-soft border border-ok/25 rounded-xl p-3.5 space-y-1.5 text-ink overflow-x-auto">
                  <div><b>y<sub>sonuç</sub>(t)</b> = y<sub>gelen</sub>(t) + y<sub>karşı</sub>(t)</div>
                  <div><b>y<sub>sonuç</sub>(t)</b> = 2A · cos((π + Δφ) / 2) · sin(2π · f · t + (π + Δφ) / 2)</div>
                  <div className="pt-1.5 border-t border-ok/25 text-ok-ink font-bold">
                    Özel Durum (Δφ = 0°): cos(90°) = 0 &nbsp;⇒&nbsp; y<sub>sonuç</sub>(t) = 0
                  </div>
                </div>
                <div className="font-mono text-xs sm:text-sm bg-sunken border border-line rounded-xl p-3 text-ink">
                  <b>Desibel Azaltımı:</b> &nbsp; ΔdB = 20 · log<sub>10</sub>(P<sub>giriş</sub> / P<sub>çıkış</sub>)
                </div>
                {!effectiveAnc ? (
                  <p className="leading-relaxed text-danger-ink bg-danger-soft border border-danger/30 rounded-lg p-2.5 text-xs">
                    <b>ANC şu an kapalı{sirenBypass ? ' (Siren Bypass)' : ''}:</b> Karşı dalga (y<sub>karşı</sub> = 0) üretilmediği için yıkıcı girişim oluşmaz; dış ses doğrudan sınıf içine girer.
                  </p>
                ) : (
                  <p className="leading-relaxed">
                    Dış gürültü ile 180° ters fazlı karşı dalga sınıf içinde üst üste bindiğinde birbirini zayıflatır (<b>yıkıcı girişim</b>).
                    Aktif <b>Δφ = {params.phase_error_deg}°</b> için teorik genlik çarpanı <b>{ampMult.toFixed(2)}×</b>
                    {ampMult < 0.15 ? ' (tam sönümleme)' : ampMult >= 1 ? ' (yapıcı girişim — gürültü artar!)' : ' (kısmi sönümleme)'}.
                  </p>
                )}
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-lg bg-sunken border border-line p-2.5">
                    <div className="text-ink-3">Gerçek Toplam ΔdB</div>
                    <div className="num text-base font-semibold text-ok">{totalDb.toFixed(1)} dB</div>
                  </div>
                  <div className="rounded-lg bg-sunken border border-line p-2.5">
                    <div className="text-ink-3">Aktif ANC Katkısı</div>
                    <div className="num text-base font-semibold text-cobalt">{ancOnlyDb.toFixed(1)} dB</div>
                  </div>
                  <div className="rounded-lg bg-sunken border border-line p-2.5">
                    <div className="text-ink-3">Sınıf İçi Seviye</div>
                    <div className="num text-base font-semibold text-ink">{outDb.toFixed(1)} dBFS</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
