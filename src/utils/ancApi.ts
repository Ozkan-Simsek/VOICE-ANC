export const API_BASE: string = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:8000';

export type AncMode = 'off' | 'passive' | 'feedforward_fxlms' | 'hybrid';
export type ScenarioId = 'exam_classroom' | 'traffic_rumble' | 'cabin_hvac' | 'high_freq_horn' | 'ambulance_siren' | 'mixed_city';

export interface AncParams {
  mode: AncMode;
  filter_length: number;
  step_size: number;
  delay_ms: number;
  phase_error_deg: number;
  siren_bypass_enabled: boolean;
  exam_mode: boolean;
  seed?: number;
}

export interface ScenarioInfo { id: ScenarioId; name: string; description: string; expectation: string }

export interface BandDb { low_80_400hz_db: number; mid_400_1000hz_db: number; high_1000_4000hz_db: number }

export interface AncResult {
  fs: number;
  scenario: string | null;
  mode: AncMode;
  dominant_freq_hz: number;
  params: AncParams & { step_size_effective: number };
  original_wav_b64: string;
  antinoise_wav_b64: string;
  cancelled_wav_b64: string;
  passive_wav_b64: string;
  levels_dbfs: { original: number; reference_mic: number; passive: number; antinoise: number; antinoise_at_ear: number; cancelled: number };
  reduction_db: { total_vs_original: number; anc_only_vs_passive: number };
  band_reduction_db: BandDb;
  band_reduction_anc_only_db: BandDb;
  band_reduction_passive_db: BandDb;
  waveform: { domain: string; t_ms: number[]; noise: number[]; antinoise: number[]; resultant: number[] };
  convergence: { t_ms: number; residual_db: number; disturbance_db: number }[];
  convergence_time_ms: number | null;
  fft_spectrum: { freq_hz: number[]; original_db: number[]; passive_db: number[]; anc_db: number[] };
  chain: {
    status: 'active' | 'bypass' | 'passive' | 'off';
    external_noise_db: number;
    reference_mic_db: number;
    dsp_output_db: number | null;
    speaker_at_ear_db: number | null;
    ear_cavity_db: number;
    error_mic_db: number;
    dsp_delay_ms: number;
    secondary_path_delay_ms: number;
    primary_path_delay_ms: number;
  };
  bypass: { siren_detected: boolean; bypass_enabled: boolean; bypass_triggered: boolean; first_detect_ms: number | null; bypassed_fraction: number; peak_freq_range_hz: number };
  causality: { primary_delay_ms: number; secondary_delay_ms: number; dsp_delay_ms: number; causal: boolean; margin_ms: number };
  diverged: boolean;
  analysis_payload: Record<string, unknown>;
  commentary: Explanation;
  elapsed_ms: number;
}

export interface Explanation { source: string; text: string; bullets: string[]; paragraphs?: string[]; model?: string }

async function parse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const j = await res.json();
      if (j?.detail) detail = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail);
    } catch { /* gövde yok */ }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

export async function getHealth(): Promise<{ status: string; dsp_engine_ready: boolean; sample_rate: number; ollama_configured: boolean }> {
  return parse(await fetch(`${API_BASE}/api/health`));
}

export async function getScenarios(): Promise<ScenarioInfo[]> {
  const j = await parse<{ scenarios: ScenarioInfo[] }>(await fetch(`${API_BASE}/api/anc/scenarios`));
  return j.scenarios;
}

export async function simulate(scenario: ScenarioId, p: AncParams): Promise<AncResult> {
  return parse(
    await fetch(`${API_BASE}/api/anc/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario, ...p }),
    }),
  );
}

export async function processAudio(file: Blob, filename: string, p: AncParams): Promise<AncResult> {
  const fd = new FormData();
  fd.append('file', file, filename);
  fd.append('mode', p.mode);
  fd.append('filter_length', String(p.filter_length));
  fd.append('step_size', String(p.step_size));
  fd.append('delay_ms', String(p.delay_ms));
  fd.append('phase_error_deg', String(p.phase_error_deg));
  fd.append('siren_bypass_enabled', String(p.siren_bypass_enabled));
  fd.append('exam_mode', String(p.exam_mode));
  return parse(await fetch(`${API_BASE}/api/anc/process-audio`, { method: 'POST', body: fd }));
}

export async function explain(payload: Record<string, unknown>): Promise<Explanation> {
  return parse(
    await fetch(`${API_BASE}/api/anc/explain`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ analysis_payload: payload }),
    }),
  );
}

export function b64ToWavUrl(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
}

/** Mono Float32 -> 16-bit PCM WAV. */
export function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

/** Mikrofondan `seconds` sn ham (işlemesiz) ses kaydeder ve 16 kHz mono WAV döner. */
export async function recordMicWav(seconds: number, onProgress?: (p: number) => void): Promise<Blob> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx({ sampleRate: 16000 });
  try {
    if (ctx.state === 'suspended') await ctx.resume();
    const src = ctx.createMediaStreamSource(stream);
    const proc = ctx.createScriptProcessor(4096, 1, 1);
    const chunks: Float32Array[] = [];
    let total = 0;
    const target = Math.round(seconds * ctx.sampleRate);
    const mute = ctx.createGain();
    mute.gain.value = 0;
    src.connect(proc);
    proc.connect(mute);
    mute.connect(ctx.destination);
    await new Promise<void>((resolve) => {
      proc.onaudioprocess = (e) => {
        const d = e.inputBuffer.getChannelData(0);
        chunks.push(new Float32Array(d));
        total += d.length;
        onProgress?.(Math.min(1, total / target));
        if (total >= target) resolve();
      };
    });
    proc.disconnect();
    src.disconnect();
    const out = new Float32Array(target);
    let o = 0;
    for (const c of chunks) {
      const n = Math.min(c.length, target - o);
      out.set(c.subarray(0, n), o);
      o += n;
      if (o >= target) break;
    }
    return encodeWav(out, ctx.sampleRate);
  } finally {
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close();
  }
}
