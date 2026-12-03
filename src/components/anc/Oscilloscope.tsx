import { useEffect, useRef } from 'react';
import type { AncResult } from '../../utils/ancApi';

const rms = (a: number[]) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / Math.max(1, a.length));

export default function Oscilloscope({ wf }: { wf: AncResult['waveform'] | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    const W = c.width, H = c.height, ch = H / 3;
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, W, H);
    if (!wf) {
      ctx.fillStyle = '#94a3b8'; ctx.font = '14px sans-serif'; ctx.fillText('Sonuç bekleniyor…', 20, H / 2);
      return;
    }
    const peak = Math.max(1e-6, ...wf.noise.map(Math.abs), ...wf.antinoise.map(Math.abs), ...wf.resultant.map(Math.abs));
    const worse = rms(wf.resultant) > rms(wf.noise) * 1.02;
    const chans = [
      { name: 'KANAL 1 • Gelen Gürültü (sınıf içi, çift cam / pasif yalıtım sonrası)', color: '#3b5bdb', data: wf.noise },
      { name: 'KANAL 2 • Ters Fazlı Anti-Gürültü (pencere hoparlörü → sınıf içi)', color: '#2dd4bf', data: wf.antinoise },
      { name: `KANAL 3 • Bileşke / Sınıf İçi Hata Dalgası${worse ? ' (YAPICI GİRİŞİM!)' : ''}`, color: worse ? '#ef4444' : '#22c55e', data: wf.resultant },
    ];
    chans.forEach((chn, i) => {
      const mid = ch * i + ch / 2;
      ctx.strokeStyle = 'rgba(148,163,184,.25)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, mid); ctx.lineTo(W, mid); ctx.stroke();
      if (i) { ctx.beginPath(); ctx.moveTo(0, ch * i); ctx.lineTo(W, ch * i); ctx.stroke(); }
      ctx.strokeStyle = chn.color; ctx.lineWidth = 2; ctx.beginPath();
      chn.data.forEach((v, k) => {
        const x = (k / (chn.data.length - 1)) * W;
        const y = mid - (v / peak) * (ch * 0.42);
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1'; ctx.font = '12px sans-serif'; ctx.fillText(chn.name, 10, ch * i + 16);
      ctx.fillStyle = '#94a3b8'; ctx.fillText(`RMS ${(20 * Math.log10(rms(chn.data) + 1e-9)).toFixed(1)} dBFS`, W - 130, ch * i + 16);
    });
    ctx.fillStyle = '#64748b'; ctx.font = '11px sans-serif';
    ctx.fillText(`0 – ${wf.t_ms[wf.t_ms.length - 1].toFixed(1)} ms (kararlı durumdan gerçek örnekler, ortak genlik ölçeği)`, 10, H - 6);
  }, [wf]);
  return <canvas ref={ref} width={900} height={330} className="w-full rounded-lg" />;
}
