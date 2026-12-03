import { useEffect, useRef, useState } from 'react';
import { Pause, Play, Repeat } from 'lucide-react';
import { b64ToWavUrl } from '../../utils/ancApi';

export type AbTrack = 'original' | 'antinoise' | 'cancelled';
type Track = AbTrack;

const TRACKS: { id: Track; label: string; sub: string; cls: string }[] = [
  { id: 'original', label: 'Dış Ortam Gürültüsü', sub: 'Pencere dışı ham ses', cls: 'bg-blue-900' },
  { id: 'antinoise', label: 'Yalnızca Anti-Gürültü', sub: '180° ters faz (pencere hoparlörü)', cls: 'bg-teal2' },
  { id: 'cancelled', label: 'ANC Sonrası Sınıf İçi', sub: 'Öğrenci masasında duyulan ses', cls: 'bg-emerald-600' },
];

interface Props {
  original: string;
  antinoise: string;
  cancelled: string;
  onPlaybackChange?: (state: { active: AbTrack; playing: boolean }) => void;
}

/** Üç WAV'ı tek zaman çizgisinde senkron çalar; yalnızca kazançlar değişir => kesintisiz A/B/C geçişi. */
export default function AbPlayer({ original, antinoise, cancelled, onPlaybackChange }: Props) {
  const ctxRef = useRef<AudioContext | null>(null);
  const buffers = useRef<Record<Track, AudioBuffer> | null>(null);
  const gains = useRef<Record<Track, GainNode> | null>(null);
  const sources = useRef<AudioBufferSourceNode[]>([]);
  const startedAt = useRef(0);
  const offset = useRef(0);
  const playingRef = useRef(false);
  const [active, setActive] = useState<Track>('original');
  const activeRef = useRef<Track>('original');
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);
  const [loop, setLoop] = useState(true);
  const loopRef = useRef(true);
  const [ready, setReady] = useState(false);

  const stopSources = () => {
    sources.current.forEach((s) => { try { s.stop(); } catch { /* zaten durdu */ } s.disconnect(); });
    sources.current = [];
  };

  const applyGains = (t: Track) => {
    const c = ctxRef.current;
    const g = gains.current;
    if (!c || !g) return;
    (Object.keys(g) as Track[]).forEach((k) => g[k].gain.setTargetAtTime(k === t ? 1 : 0, c.currentTime, 0.01));
  };

  const startAt = (o: number) => {
    const c = ctxRef.current;
    const b = buffers.current;
    const g = gains.current;
    if (!c || !b || !g) return;
    stopSources();
    (Object.keys(b) as Track[]).forEach((k) => {
      const src = c.createBufferSource();
      src.buffer = b[k];
      src.loop = loopRef.current;
      src.connect(g[k]);
      src.start(0, o);
      sources.current.push(src);
    });
    startedAt.current = c.currentTime - o;
    offset.current = o;
    playingRef.current = true;
    setPlaying(true);
  };

  // Yeni sonuç geldiğinde tamponları yeniden çöz
  useEffect(() => {
    let cancelledFlag = false;
    setReady(false);
    stopSources();
    playingRef.current = false;
    setPlaying(false);
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!ctxRef.current) ctxRef.current = new Ctx();
    const ctx = ctxRef.current;
    const dec = async (b64: string) => {
      const url = b64ToWavUrl(b64);
      try {
        const ab = await (await fetch(url)).arrayBuffer();
        return await ctx.decodeAudioData(ab);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    void Promise.all([dec(original), dec(antinoise), dec(cancelled)]).then(([o, a, c]) => {
      if (cancelledFlag) return;
      buffers.current = { original: o, antinoise: a, cancelled: c };
      const mk = (): GainNode => { const g = ctx.createGain(); g.gain.value = 0; g.connect(ctx.destination); return g; };
      if (gains.current) Object.values(gains.current).forEach((g) => g.disconnect());
      gains.current = { original: mk(), antinoise: mk(), cancelled: mk() };
      applyGains(activeRef.current);
      setDur(o.duration);
      offset.current = 0;
      setPos(0);
      setReady(true);
    });
    return () => { cancelledFlag = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [original, antinoise, cancelled]);

  // Konum göstergesi
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const c = ctxRef.current;
      if (c && playingRef.current && dur > 0) {
        const t = c.currentTime - startedAt.current;
        if (!loopRef.current && t >= dur) {
          stopSources();
          playingRef.current = false;
          offset.current = 0;
          setPlaying(false);
          setPos(0);
        } else {
          setPos(t % dur);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [dur]);

  const cbRef = useRef(onPlaybackChange);
  cbRef.current = onPlaybackChange;
  useEffect(() => { cbRef.current?.({ active, playing }); }, [active, playing]);

  useEffect(() => () => {
    stopSources();
    void ctxRef.current?.close();
    ctxRef.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = async () => {
    const c = ctxRef.current;
    if (!c || !ready) return;
    if (c.state === 'suspended') await c.resume();
    if (playingRef.current) {
      offset.current = (c.currentTime - startedAt.current) % dur;
      stopSources();
      playingRef.current = false;
      setPlaying(false);
    } else {
      startAt(offset.current);
    }
  };

  const select = (t: Track) => {
    activeRef.current = t;
    setActive(t);
    applyGains(t);
  };

  const seek = (v: number) => {
    setPos(v);
    offset.current = v;
    if (playingRef.current) startAt(v);
  };

  return (
    <div className="space-y-3">
      <div className="grid md:grid-cols-3 gap-2">
        {TRACKS.map((t) => (
          <button
            key={t.id}
            onClick={() => select(t.id)}
            className={`text-left rounded-lg px-3 py-2.5 border-2 transition ${active === t.id ? `${t.cls} text-white border-transparent shadow` : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'}`}
          >
            <div className="font-semibold text-sm">{t.label}</div>
            <div className={`text-xs ${active === t.id ? 'text-white/80' : 'text-slate-500'}`}>{t.sub}</div>
          </button>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <button className="btn btn-primary w-28" onClick={() => void toggle()} disabled={!ready}>
          {playing ? <><Pause size={16} /> Duraklat</> : <><Play size={16} /> Çal</>}
        </button>
        <input
          type="range" min={0} max={dur || 1} step={0.01} value={pos} disabled={!ready}
          onChange={(e) => seek(Number(e.target.value))} className="flex-1 accent-blue-700"
        />
        <span className="text-xs text-slate-600 tabular-nums w-24 text-right">{pos.toFixed(1)} / {dur.toFixed(1)} sn</span>
        <button
          className={`btn ${loop ? 'btn-teal' : 'btn-ghost'}`}
          onClick={() => { loopRef.current = !loop; setLoop(!loop); sources.current.forEach((s) => { s.loop = !loop; }); }}
          title="Döngü"
        >
          <Repeat size={16} />
        </button>
      </div>
      <div className="text-[11px] text-slate-500">
        Üç ses aynı zaman çizgisinde çalar; düğmeler yalnızca hangisinin duyulacağını değiştirir (kesintisiz geçiş). En iyi sonuç için kulaklık kullanın. Üç kayıt ortak ses seviyesiyle ölçeklenmiştir; bağıl seviye farkı gerçektir.
      </div>
    </div>
  );
}
