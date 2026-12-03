import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { SENSORS } from '../data/mockData';

export function dbColor(db: number) {
  return db < 62 ? '#15803D' : db < 80 ? '#D97706' : '#DC2626';
}

/** Arayüz metinleri için anlamsal ton (renk + ikon + etiketle birlikte kullanılır). */
export function dbTone(db: number): 'ok' | 'warn' | 'danger' {
  return db < 62 ? 'ok' : db < 80 ? 'warn' : 'danger';
}

interface Props {
  levels: Record<string, number>;
  selectedId: string;
  onSelect: (id: string) => void;
}

export default function AnkaraSensorMap({ levels, selectedId, onSelect }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layers = useRef<Record<string, { circle: L.Circle; dot: L.CircleMarker }>>({});
  const [fallback, setFallback] = useState(false);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (fallback || !el.current) return;
    const m = L.map(el.current, { zoomControl: true }).setView([39.9125, 32.8], 12);
    map.current = m;
    let loaded = 0, errors = 0;
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; OpenStreetMap katkıda bulunanlar',
    });
    tiles.on('tileload', () => { loaded++; });
    tiles.on('tileerror', () => { errors++; if (errors >= 4 && loaded === 0) setFallback(true); });
    tiles.addTo(m);
    const timer = window.setTimeout(() => { if (loaded === 0) setFallback(true); }, 8000);

    SENSORS.forEach((s) => {
      const circle = L.circle([s.lat, s.lng], { radius: 450, color: '#15803D', fillColor: '#15803D', fillOpacity: 0.22, weight: 2 }).addTo(m);
      const dot = L.circleMarker([s.lat, s.lng], { radius: 8, color: '#fff', weight: 2.5, fillColor: '#1D4ED8', fillOpacity: 1 }).addTo(m);
      dot.bindTooltip(`${s.name}`, { direction: 'top' });
      const click = () => onSelectRef.current(s.id);
      circle.on('click', click);
      dot.on('click', click);
      layers.current[s.id] = { circle, dot };
    });
    setTimeout(() => m.invalidateSize(), 100);
    return () => {
      clearTimeout(timer);
      m.remove();
      map.current = null;
      layers.current = {};
    };
  }, [fallback]);

  useEffect(() => {
    SENSORS.forEach((s) => {
      const l = layers.current[s.id];
      if (!l) return;
      const c = dbColor(levels[s.id] ?? s.base);
      l.circle.setStyle({ color: c, fillColor: c, weight: s.id === selectedId ? 4 : 2, fillOpacity: s.id === selectedId ? 0.38 : 0.2 });
      l.circle.setRadius(300 + Math.max(0, (levels[s.id] ?? s.base) - 50) * 12);
      l.dot.setStyle({ fillColor: s.id === selectedId ? '#0F766E' : '#1D4ED8', radius: s.id === selectedId ? 10 : 8 });
    });
  }, [levels, selectedId, fallback]);

  if (fallback) return <SvgFallback levels={levels} selectedId={selectedId} onSelect={onSelect} />;
  return <div ref={el} className="z-0 h-full min-h-[380px] w-full rounded-xl" role="application" aria-label="Ankara hassas bölge sensör haritası" />;
}

function SvgFallback({ levels, selectedId, onSelect }: Props) {
  const lats = SENSORS.map((s) => s.lat), lngs = SENSORS.map((s) => s.lng);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const px = (lng: number) => 60 + ((lng - minLng) / (maxLng - minLng)) * 480;
  const py = (lat: number) => 340 - ((lat - minLat) / (maxLat - minLat)) * 280;
  return (
    <div className="relative w-full h-full min-h-[380px]">
      <svg viewBox="0 0 600 400" className="h-full w-full rounded-xl" role="img" aria-label="Şematik Ankara sensör haritası">
        <rect width="600" height="400" style={{ fill: 'var(--c-sunken)' }} />
        {[60, 140, 220, 300].map((y) => <line key={y} x1="0" x2="600" y1={y} y2={y + 20} style={{ stroke: 'var(--c-line)' }} strokeWidth="14" />)}
        {[90, 220, 360, 500].map((x) => <line key={x} y1="0" y2="400" x1={x} x2={x + 25} style={{ stroke: 'var(--c-line)' }} strokeWidth="10" />)}
        <text x="14" y="24" fontSize="13" style={{ fill: 'var(--c-ink-3)' }} fontWeight="600">Şematik Ankara Haritası (çevrimdışı yedek)</text>
        {SENSORS.map((s) => {
          const db = levels[s.id] ?? s.base;
          const c = dbColor(db);
          return (
            <g key={s.id} onClick={() => onSelect(s.id)} style={{ cursor: 'pointer' }} role="button" tabIndex={0} aria-label={`${s.name}: ${Math.round(db)} dB`} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onSelect(s.id); }}>
              <circle cx={px(s.lng)} cy={py(s.lat)} r={22 + (db - 55) * 0.8} fill={c} fillOpacity=".25" stroke={c} strokeWidth={s.id === selectedId ? 4 : 2} />
              <circle cx={px(s.lng)} cy={py(s.lat)} r="8" fill={s.id === selectedId ? '#0F766E' : '#1D4ED8'} stroke="#fff" strokeWidth="2" />
              <text x={px(s.lng)} y={py(s.lat) - 30} textAnchor="middle" fontSize="11" fontWeight="700" style={{ fill: 'var(--c-ink)' }}>{s.name.split(' ').slice(0, 2).join(' ')}</text>
              <text x={px(s.lng)} y={py(s.lat) + 36} textAnchor="middle" fontSize="12" fontWeight="700" fontFamily="JetBrains Mono, monospace" fill={c}>{Math.round(db)} dB</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
