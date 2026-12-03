import { Gauge, Landmark, Mic, MicOff, ShieldCheck, Siren, Volume2, Target } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import AnkaraSensorMap, { dbColor } from '../components/AnkaraSensorMap';
import { AUTHORITIES, SENSORS, WHO_INDOOR_LIMIT_DB, sensorById } from '../data/mockData';
import { useStore } from '../store';

const ENVELOPE_PASSIVE_DB = 15; // kapalı çift cam / sınıf cephesi temel pasif yalıtımı

export default function Dashboard() {
  const s = useStore();
  const sensor = sensorById(s.selectedId);
  const avg = SENSORS.reduce((a, x) => a + (s.levels[x.id] ?? x.base), 0) / SENSORS.length;
  const level = s.levels[sensor.id] ?? sensor.base;
  const passive = ENVELOPE_PASSIVE_DB;
  const indoorOf = (db: number) => Math.max(20, db - passive - s.ancSavingDb);
  const indoor = indoorOf(level);
  const compliant = SENSORS.filter((x) => indoorOf(s.levels[x.id] ?? x.base) <= WHO_INDOOR_LIMIT_DB).length;
  const micOn = s.micMode !== 'off';

  const kpis = [
    { icon: Gauge, label: 'Anlık Ortalama Ortam Gürültüsü', value: `${avg.toFixed(1)} dB`, sub: '4 sensör ortalaması', c: 'text-cobalt bg-blue-50' },
    {
      icon: Volume2, label: 'Aktif Pencere ANC Kazanımı',
      value: s.sirenActive ? 'BYPASS (0 dB)' : s.lab ? `${s.ancSavingDb.toFixed(1)} dB / %${Math.round(s.ancSavingPct)}` : 'Ölçülmedi',
      sub: s.sirenActive ? 'Siren güvenlik kilidi aktif' : s.lab ? `Son ölçüm: ${s.lab.label} (${s.lab.mode === 'hybrid' ? 'hibrit' : 'feedforward'})` : 'ANC Laboratuvarı\'nda çalıştırın', c: s.sirenActive ? 'text-red-600 bg-red-50' : 'text-teal2 bg-teal-50',
    },
    {
      icon: Target, label: 'DSÖ 35 dB İç Mekân Hedefi Uyumu',
      value: `${compliant} / ${SENSORS.length} bölge`, sub: `Seçili bölge tahmini: ${indoor.toFixed(1)} dB`, c: compliant === SENSORS.length ? 'text-green-700 bg-green-50' : compliant === 0 ? 'text-red-600 bg-red-50' : 'text-amber-600 bg-amber-50',
    },
    {
      icon: Siren, label: 'Acil Durum Siren Bypass Durumu',
      value: s.sirenActive ? 'AKTİF' : 'Pasif', sub: s.sirenActive ? 'ANC şeffaf modda (bypass)' : 'ANC normal çalışıyor', c: s.sirenActive ? 'text-red-600 bg-red-50' : 'text-slate-600 bg-slate-100',
    },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((k) => (
          <div key={k.label} className="card p-4 flex items-center gap-4">
            <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${k.c}`}><k.icon size={24} /></div>
            <div className="min-w-0">
              <div className="text-xs text-slate-500 font-medium">{k.label}</div>
              <div className="text-xl font-extrabold text-slate-900">{k.value}</div>
              <div className="text-xs text-slate-500">{k.sub}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {micOn ? <Mic className="text-emerald-600" /> : <MicOff className="text-slate-400" />}
          <div>
            <div className="font-semibold text-sm">Canlı Mikrofon & AI Modu (MediaPipe YAMNet)</div>
            <div className="text-xs text-slate-500">
              {micOn && s.micFrame ? (
                <>Canlı: <b>{s.micFrame.db.toFixed(0)} dB</b> • Etiket: <b>{s.micFrame.label}</b> {s.micFrame.labelScore > 0 && `(%${Math.round(s.micFrame.labelScore * 100)})`}</>
              ) : micOn ? 'Mikrofon açılıyor…' : 'Kapalı: gerçekçi simülasyon akıyor.'}
            </div>
          </div>
        </div>
        <label className="flex items-center gap-2 cursor-pointer select-none">
          <span className="text-sm font-medium">Mikrofonu Aç (MediaPipe AI)</span>
          <input type="checkbox" className="sr-only peer" checked={micOn} onChange={(e) => (e.target.checked ? s.startMic() : s.stopMic())} />
          <span className="w-11 h-6 rounded-full bg-slate-300 peer-checked:bg-teal2 relative transition after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:bg-white after:rounded-full after:transition peer-checked:after:translate-x-5" />
        </label>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="card p-3 xl:col-span-2">
          <div className="flex items-center justify-between px-2 pb-2">
            <div className="font-semibold">Ankara Hassas Bölge Sensör Haritası</div>
            <div className="flex gap-3 text-xs">
              <span className="flex items-center gap-1"><i className="w-3 h-3 rounded-full bg-green-600" /> &lt;62</span>
              <span className="flex items-center gap-1"><i className="w-3 h-3 rounded-full bg-amber-500" /> 62–80</span>
              <span className="flex items-center gap-1"><i className="w-3 h-3 rounded-full bg-red-600" /> &gt;80 dB</span>
            </div>
          </div>
          <div className="h-[460px] relative z-0">
            <AnkaraSensorMap levels={s.levels} selectedId={s.selectedId} onSelect={s.setSelectedId} />
          </div>
        </div>

        <div className="card p-4 space-y-3">
          <div>
            <div className="text-xs text-slate-500">{sensor.type} • DSÖ iç sınır {sensor.limit} dB</div>
            <div className="font-bold leading-tight">{sensor.name}</div>
          </div>
          <div className="flex items-end gap-4">
            <div className="text-4xl font-extrabold" style={{ color: dbColor(level) }}>{level.toFixed(1)}<span className="text-base ml-1">dB</span></div>
            <div className="text-xs text-slate-600 pb-1">Tahmini sınıf / iç mekân: <b>{indoor.toFixed(1)} dB</b>{indoor > sensor.limit ? <span className="text-red-600"> (sınır aşımı)</span> : <span className="text-green-700"> (uygun)</span>}</div>
          </div>
          <div className="h-44">
            <ResponsiveContainer>
              <LineChart data={s.history[sensor.id] ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="t" tick={{ fontSize: 10 }} interval="preserveEnd" minTickGap={40} />
                <YAxis domain={[40, 115]} tick={{ fontSize: 10 }} width={30} />
                <Tooltip />
                <ReferenceLine y={85} stroke="#dc2626" strokeDasharray="4 4" />
                <Line type="monotone" dataKey="db" stroke="#1D4ED8" strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className={`rounded-lg px-3 py-2 text-sm flex items-center gap-2 ${s.sirenActive ? 'bg-red-50 text-red-700' : s.lab ? 'bg-teal-50 text-teal-800' : 'bg-slate-100 text-slate-600'}`}>
            <ShieldCheck size={16} />
            ANC: {s.sirenActive ? 'BYPASS (siren algılandı)' : s.lab ? `Ölçülen kazanım ${s.ancSavingDb.toFixed(1)} dB` : 'laboratuvar ölçümü yok'}
          </div>
          <div className="text-[11px] text-slate-500">Sınıf içi tahmini = dış seviye − çift cam/cephe pasif yalıtımı ({passive} dB) − aktif Pencere ANC kazanımı ({s.ancSavingDb.toFixed(1)} dB).</div>
        </div>
      </div>

      <div className="card p-4">
        <div className="flex items-center gap-2 font-semibold mb-3"><Landmark size={18} /> Türkiye'de Gürültü Denetiminden Sorumlu Kamu Kurumları</div>
        <div className="grid md:grid-cols-2 xl:grid-cols-5 gap-3">
          {AUTHORITIES.map((a) => (
            <div key={a.name} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-sm font-semibold text-slate-800 leading-snug">{a.name}</div>
              <div className="text-xs text-slate-600 mt-1">{a.role}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
