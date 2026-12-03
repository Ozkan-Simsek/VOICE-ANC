import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Headphones, Pause, Play, Repeat } from 'lucide-react';
import { cx } from '../ui';
import { b64ToWavUrl } from '../../utils/ancApi';

export type AbTrack = 'original' | 'antinoise' | 'cancelled';
type Track = AbTrack;

const TRACKS: { id: Track; key: string; label: string; sub: string; color: string; wave: string }[] = [
  { id: 'original', key: 'A', label: 'Dış Ortam Gürültüsü', sub: 'Pencere dışı ham ses', color: 'var(--c-cobalt)', wave: 'M0 8 Q3 1 6 8 T12 8 T18 8 T24 8' },
  { id: 'antinoise', key: 'B', label: 'Yalnızca Anti-Gürültü', sub: '180° ters faz (pencere hoparlörü)', color: 'var(--c-accent)', wave: 'M0 8 Q3 15 6 8 T12 8 T18 8 T24 8' },
  { id: 'cancelled', key: 'C', label: 'ANC Sonrası Sınıf İçi', sub: 'Öğrenci masasında duyulan ses', color: 'var(--c-ok)', wave: 'M0 8 Q3 6 6 8 T12 8 T18 8 T24 8' },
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

  const pct = dur > 0 ? (pos / dur) * 100 : 0;

  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Dinlenecek kanal">
        {TRACKS.map((t) => {
          const on = active === t.id;
          return (
            <button
              key={t.id}
              role="radio"
              aria-checked={on}
              onClick={() => select(t.id)}
              className={cx('relative flex min-h-[64px] items-center gap-3 rounded-xl border bg-card px-3 py-2.5 text-left transition', on ? 'shadow-sm' : 'border-line hover:bg-sunken')}
              style={on ? { borderColor: t.color, boxShadow: `0 0 0 1px ${t.color}, 0 6px 18px -12px ${t.color}` } : undefined}
            >
              <span className="num flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold" style={on ? { background: t.color, color: 'var(--c-card)' } : { background: 'var(--c-sunken)', color: t.color }}>{t.key}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold leading-tight text-ink">{t.label}</span>
                <span className="block truncate text-xs text-ink-3">{t.sub}</span>
              </span>
              <svg width="24" height="16" viewBox="0 0 24 16" aria-hidden className="shrink-0"><path d={t.wave} fill="none" stroke={t.color} strokeWidth="2" strokeLinecap="round" /></svg>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-sunken p-2.5 sm:flex-nowrap">
        <button
          className="btn btn-primary h-11 w-11 shrink-0 rounded-full p-0"
          onClick={() => void toggle()} disabled={!ready}
          aria-label={playing ? 'Duraklat' : 'Çal'}
        >
          {playing ? <Pause size={18} /> : <Play size={18} className="translate-x-[1px]" />}
        </button>
        <div className="min-w-[160px] flex-1">
          <input
            type="range" min={0} max={dur || 1} step={0.01} value={pos} disabled={!ready}
            aria-label="Oynatma konumu"
            onChange={(e) => seek(Number(e.target.value))} className="range"
            style={{ '--pct': `${pct}%`, '--fill': TRACKS.find((t) => t.id === active)?.color } as CSSProperties}
          />
        </div>
        <span className="num w-[92px] shrink-0 text-right text-xs font-medium text-ink-2">{pos.toFixed(1)} / {dur.toFixed(1)} sn</span>
        <button
          className={cx('btn btn-icon shrink-0', loop ? 'btn-teal' : 'btn-ghost')}
          onClick={() => { loopRef.current = !loop; setLoop(!loop); sources.current.forEach((s) => { s.loop = !loop; }); }}
          title="Döngü" aria-label="Döngü" aria-pressed={loop}
        >
          <Repeat size={16} />
        </button>
      </div>
      <p className="flex gap-2 text-xs leading-relaxed text-ink-3">
        <Headphones size={14} className="mt-0.5 shrink-0" aria-hidden />
        <span>Üç ses aynı zaman çizgisinde çalar; düğmeler yalnızca hangisinin duyulacağını değiştirir (kesintisiz geçiş). En iyi sonuç için kulaklık kullanın. Üç kayıt ortak ses seviyesiyle ölçeklenmiştir; bağıl seviye farkı gerçektir.</span>
      </p>
    </div>
  );
}
