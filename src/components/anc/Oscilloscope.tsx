import { useEffect, useRef } from 'react';
import type { AncResult } from '../../utils/ancApi';
import { INSTRUMENT } from '../../theme';

const rms = (a: number[]) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / Math.max(1, a.length));
const MONO = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
const W = 900, H = 330;

export default function Oscilloscope({ wf }: { wf: AncResult['waveform'] | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = W * dpr; c.height = H * dpr;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const ch = H / 3;
    ctx.fillStyle = INSTRUMENT.bg;
    ctx.fillRect(0, 0, W, H);
    // ince ızgara (osiloskop graticule)
    ctx.strokeStyle = 'rgba(148,163,184,.07)'; ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += W / 18) { ctx.beginPath(); ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, H); ctx.stroke(); }
    if (!wf) {
      ctx.fillStyle = INSTRUMENT.axis; ctx.font = `13px ${MONO}`; ctx.fillText('SİNYAL BEKLENİYOR…', 20, H / 2);
      return;
    }
    const peak = Math.max(1e-6, ...wf.noise.map(Math.abs), ...wf.antinoise.map(Math.abs), ...wf.resultant.map(Math.abs));
    const worse = rms(wf.resultant) > rms(wf.noise) * 1.02;
    const chans = [
      { name: 'CH1  Gelen Gürültü (pasif yalıtım sonrası)', color: INSTRUMENT.blue, data: wf.noise },
      { name: 'CH2  Ters Fazlı Anti-Gürültü (pencere hoparlörü)', color: INSTRUMENT.teal, data: wf.antinoise },
      { name: `CH3  Bileşke / Sınıf İçi Hata${worse ? '  ▲ YAPICI GİRİŞİM' : ''}`, color: worse ? INSTRUMENT.red : INSTRUMENT.green, data: wf.resultant },
    ];
    chans.forEach((chn, i) => {
      const mid = ch * i + ch / 2;
      ctx.strokeStyle = 'rgba(148,163,184,.22)'; ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.beginPath(); ctx.moveTo(0, mid + .5); ctx.lineTo(W, mid + .5); ctx.stroke();
      ctx.setLineDash([]);
      if (i) { ctx.strokeStyle = 'rgba(148,163,184,.28)'; ctx.beginPath(); ctx.moveTo(0, ch * i + .5); ctx.lineTo(W, ch * i + .5); ctx.stroke(); }
      ctx.strokeStyle = chn.color; ctx.lineWidth = 2; ctx.lineJoin = 'round';
      ctx.shadowColor = chn.color; ctx.shadowBlur = 6;
      ctx.beginPath();
      chn.data.forEach((v, k) => {
        const x = (k / (chn.data.length - 1)) * W;
        const y = mid - (v / peak) * (ch * 0.4);
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.shadowBlur = 0;
      // kanal etiketi
      ctx.fillStyle = chn.color; ctx.fillRect(10, ch * i + 9, 3, 12);
      ctx.fillStyle = INSTRUMENT.ink; ctx.font = `600 11.5px ${MONO}`; ctx.fillText(chn.name, 19, ch * i + 19);
      const r = `RMS ${(20 * Math.log10(rms(chn.data) + 1e-9)).toFixed(1)} dBFS`;
      ctx.font = `11.5px ${MONO}`; ctx.fillStyle = INSTRUMENT.axis;
      ctx.fillText(r, W - ctx.measureText(r).width - 12, ch * i + 19);
    });
    ctx.fillStyle = '#64748B'; ctx.font = `10.5px ${MONO}`;
    ctx.fillText(`t = 0 – ${wf.t_ms[wf.t_ms.length - 1].toFixed(1)} ms · kararlı durum · ortak genlik ölçeği`, 12, H - 7);
  }, [wf]);
  return <canvas ref={ref} width={W} height={H} className="block h-auto w-full rounded-lg" role="img" aria-label="3 kanallı osiloskop: gelen gürültü, anti-gürültü ve bileşke dalga" />;
}
