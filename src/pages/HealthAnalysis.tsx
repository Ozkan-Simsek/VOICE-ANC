import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BookOpen, Brain, BedDouble } from 'lucide-react';
import { HEALTH_MATRIX, HEALTH_SCENARIOS, SOURCES, WHO_COMPARISON } from '../data/mockData';
import { useStore } from '../store';

export default function HealthAnalysis() {
  const [id, setId] = useState('hybrid');
  const { lab } = useStore();
  const sc = HEALTH_SCENARIOS.find((x) => x.id === id)!;
  const col = (v: number, inv = false) => ((inv ? 100 - v : v) > 66 ? 'bg-red-500' : (inv ? 100 - v : v) > 40 ? 'bg-amber-500' : 'bg-teal2');
  return (
    <div className="space-y-5">
      {lab && (
        <div className="card p-4 border-teal-300 bg-teal-50 text-sm text-teal-900">
          <b>ANC Laboratuvarı'ndan gerçek ölçüm</b> ({lab.label}, {lab.mode === 'hybrid' ? 'hibrit' : 'feedforward'}): pasif yalıtım −{lab.passiveDb.toFixed(1)} dB, aktif ANC katkısı −{lab.ancOnlyDb.toFixed(1)} dB
          (80–400 Hz: −{lab.lowBandDb.toFixed(1)} dB, 1–4 kHz: {lab.highBandDb >= 0 ? '−' : '+'}{Math.abs(lab.highBandDb).toFixed(1)} dB), toplam −{lab.totalDb.toFixed(1)} dB.
          Aşağıdaki senaryo değerleri literatür ve fizik modelinden türetilmiş gösterim amaçlı tahminlerdir.
        </div>
      )}      <div className="card p-4">
        <div className="font-semibold mb-1">DSÖ Sınırları vs. Türkiye Saha Ölçümleri (dB)</div>
        <div className="text-xs text-slate-500 mb-2">Kayseri çalışması: %41 baş ağrısı, %24 stres bildirimi. Koyu mavi = alt değer, turkuaz = üst değer.</div>
        <div className="h-72">
          <ResponsiveContainer>
            <BarChart data={WHO_COMPARISON} layout="vertical" margin={{ left: 30, right: 20 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis type="number" domain={[0, 80]} unit=" dB" />
              <YAxis type="category" dataKey="name" width={170} tick={{ fontSize: 12 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="alt" name="Alt değer" fill="#1D4ED8" radius={[0, 4, 4, 0]} />
              <Bar dataKey="ust" name="Üst değer" fill="#0D9488" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card p-4">
        <div className="font-semibold mb-3">İnteraktif Senaryo Karşılaştırıcısı</div>
        <div className="grid md:grid-cols-3 gap-3">
          {HEALTH_SCENARIOS.map((x) => (
            <button key={x.id} onClick={() => setId(x.id)} className={`text-left p-3 rounded-lg border-2 transition ${id === x.id ? 'border-cobalt bg-blue-50' : 'border-slate-200 hover:bg-slate-50'}`}>
              <div className="font-semibold text-sm">{x.title}</div>
              <div className="text-xs text-slate-600 mt-1">{x.desc}</div>
            </button>
          ))}
        </div>
        <div className="grid md:grid-cols-4 gap-3 mt-4">
          <div className="rounded-xl bg-slate-50 p-4"><div className="text-xs text-slate-500">Tahmini iç mekân dB</div><div className="text-3xl font-extrabold">{sc.indoorDb} dB</div><div className="text-xs text-slate-500">Hedef ≤35 dB</div></div>
          <div className="rounded-xl bg-slate-50 p-4"><div className="text-xs text-slate-500">DSÖ uyumluluk</div><div className="text-3xl font-extrabold">%{sc.compliance}</div><Bar2 v={sc.compliance} c={col(sc.compliance, true)} /></div>
          <div className="rounded-xl bg-slate-50 p-4"><div className="text-xs text-slate-500 flex items-center gap-1"><BedDouble size={13} /> Uyku / deliryum riski</div><div className="text-3xl font-extrabold">{sc.sleepRisk}<span className="text-sm">/100 • {sc.riskLabel}</span></div><Bar2 v={sc.sleepRisk} c={col(sc.sleepRisk)} /></div>
          <div className="rounded-xl bg-slate-50 p-4"><div className="text-xs text-slate-500 flex items-center gap-1"><Brain size={13} /> Öğrenci odaklanma</div><div className="text-3xl font-extrabold">{sc.focus}<span className="text-sm">/100</span></div><Bar2 v={sc.focus} c={col(sc.focus, true)} /></div>
        </div>
        <div className="text-[11px] text-slate-500 mt-2">Değerler literatür ve ANC fizik modelinden türetilmiş gösterim amaçlı tahminlerdir; saha doğrulaması gerektirir.</div>
      </div>

      <div className="card p-4 overflow-auto">
        <div className="font-semibold mb-3">Yarar–Zarar ve Mühendislik Çözüm Matrisi</div>
        <table className="w-full text-sm min-w-[800px]">
          <thead><tr className="bg-navy text-white text-left">
            {['Boyut', 'Sağlık Yararı', 'ANC Potansiyel Riski / Zararı', 'SESKOR Mühendislik Önlemi'].map((h) => <th key={h} className="p-2.5 font-semibold">{h}</th>)}
          </tr></thead>
          <tbody>
            {HEALTH_MATRIX.map((r, i) => (
              <tr key={r.dim} className={`align-top border-b border-slate-200 ${i % 2 ? 'bg-slate-50' : ''}`}>
                <td className="p-2.5 font-semibold">{r.dim}</td>
                <td className="p-2.5 text-teal-800">{r.benefit}</td>
                <td className="p-2.5 text-red-700">{r.risk}</td>
                <td className="p-2.5 text-blue-900">{r.measure}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card p-4">
        <div className="font-semibold mb-3 flex items-center gap-2"><BookOpen size={18} /> Bilimsel Kaynakça</div>
        <ol className="space-y-2 text-sm list-decimal pl-5">
          {SOURCES.map((x) => (
            <li key={x.title}>
              {x.url ? <a href={x.url} target="_blank" rel="noreferrer" className="font-semibold text-cobalt underline">{x.title}</a> : <b>{x.title}</b>}
              <div className="text-xs text-slate-600">{x.note}</div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function Bar2({ v, c }: { v: number; c: string }) {
  return <div className="h-2 bg-slate-200 rounded-full mt-2 overflow-hidden"><div className={`h-full ${c} transition-all`} style={{ width: `${v}%` }} /></div>;
}
