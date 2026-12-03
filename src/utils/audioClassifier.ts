export type DetectKind = 'rumble' | 'highfreq' | 'speech' | 'siren';
export type Scores = Record<DetectKind, number>;
export type Scenario = 'idle' | DetectKind;

export interface Frame {
  db: number;
  label: string;
  labelScore: number;
  scores: Scores;
}

export const CLASS_LABELS: Record<DetectKind, { title: string; band: string; yamnet: string }> = {
  rumble: { title: 'Düşük Frekanslı Sürekli Uğultu', band: '80–400 Hz', yamnet: 'Traffic noise · Engine · Rumble · Hum · Air conditioning' },
  highfreq: { title: 'Yüksek Frekanslı Ani Gürültü', band: '> 1 kHz', yamnet: 'Vehicle horn · Air horn · Beep · Screech · Alarm' },
  speech: { title: 'Konuşma / Orta Frekans', band: '300–3000 Hz', yamnet: 'Speech · Conversation · Babbling' },
  siren: { title: 'Acil Durum Sireni', band: '650–1500 Hz tarama', yamnet: 'Siren · Ambulance (siren) · Fire engine (siren) · Police car (siren)' },
};

const GROUPS: Record<DetectKind, string[]> = {
  rumble: ['traffic noise, roadway noise', 'engine', 'motor vehicle (road)', 'vehicle', 'car', 'idling', 'accelerating, revving, vroom', 'rumble', 'hum', 'mains hum', 'mechanical fan', 'air conditioning', 'truck', 'bus'],
  highfreq: ['vehicle horn, car horn, honking', 'honk', 'toot', 'car alarm', 'air horn, truck horn', 'foghorn', 'train horn', 'beep, bleep', 'whistle', 'screech', 'squeal', 'alarm', 'smoke detector, smoke alarm', 'bang'],
  speech: ['speech', 'male speech, man speaking', 'female speech, woman speaking', 'child speech, kid speaking', 'conversation', 'narration, monologue', 'babbling', 'hubbub, speech noise, speech babble', 'shout'],
  siren: ['siren', 'ambulance (siren)', 'fire engine, fire truck (siren)', 'police car (siren)', 'emergency vehicle', 'civil defense siren'],
};

export type AncAction = 'idle' | 'anc_active' | 'passive_dominant' | 'partial' | 'bypass';

export interface AncDecision {
  action: AncAction;
  title: string;
  detail: string;
  kind: DetectKind | null;
}

/** ANC Karar Motoru: sınıflandırma çıktısını ANC davranışına çevirir. */
export function decideAnc(s: Scores, examMode = true): AncDecision {
  if (s.siren > 0.4) {
    return { action: 'bypass', kind: 'siren', title: 'OTOMATİK BYPASS (Şeffaf Mod)', detail: 'Acil durum sireni algılandı: pencere ANC çıkışı sıfırlandı, siren maskelenmeden sınıfa ulaşır.' };
  }
  const best = (['rumble', 'highfreq', 'speech'] as const).reduce((a, k) => (s[k] > s[a] ? k : a), 'rumble' as 'rumble' | 'highfreq' | 'speech');
  if (s[best] < 0.3) {
    return { action: 'idle', kind: null, title: 'İzleme (belirgin dış kaynak yok)', detail: 'Baskın bir dış gürültü algılanmadı; Pencere ANC sessiz beklemede.' };
  }
  if (best === 'rumble') return { action: 'anc_active', kind: best, title: 'ANC AKTİF (Yüksek Sönümleme)', detail: 'Düşük frekanslı sürekli uğultu: uzun dalga boyu nedeniyle FxNLMS ters faz ile en yüksek verim.' };
  if (best === 'highfreq') return { action: 'passive_dominant', kind: best, title: 'PASİF YALITIM BASKIN (ANC Sınırı)', detail: 'Yüksek frekanslı ani gürültü: dalga boyu kısa, ANC zayıf; çift cam/cephe pasif yalıtımı belirleyici.' };
  if (examMode) {
    return { action: 'anc_active', kind: best, title: 'MAKSİMUM İZOLASYON (Sınav Modu)', detail: 'Dış konuşma / bahçe / koridor sesi algılandı: Sınav Modu açık olduğu için orta frekans konuşma bileşenleri de bastırılıyor.' };
  }
  return { action: 'partial', kind: best, title: 'KISMİ SÖNÜMLEME', detail: 'Konuşma / orta frekans: normal modda kontrollü, kısmi sönümleme uygulanır.' };
}

export function mapCategories(cats: { categoryName: string; score: number }[]): Scores {
  const s: Scores = { rumble: 0, highfreq: 0, speech: 0, siren: 0 };
  for (const c of cats) {
    const n = c.categoryName.toLowerCase();
    (Object.keys(GROUPS) as DetectKind[]).forEach((k) => {
      if (GROUPS[k].includes(n)) s[k] = Math.max(s[k], c.score);
    });
  }
  return s;
}

const WASM_URL = `${import.meta.env.BASE_URL}mediapipe-wasm`;
const MODEL_URL = `${import.meta.env.BASE_URL}models/yamnet.tflite`;
const WIN = 15600; // YAMNet 0.975 sn @ 16 kHz

interface Callbacks {
  onFrame: (f: Frame) => void;
  onTrigger: (k: DetectKind, f: Frame) => void;
  onMode: (m: 'ai' | 'mic') => void;
}

export class AudioEngine {
  private ctx?: AudioContext;
  private analyser?: AnalyserNode;
  private stream?: MediaStream;
  private proc?: ScriptProcessorNode;
  private clf: any = null;
  private timer?: number;
  private buf = new Float32Array(WIN);
  private filled = 0;
  private scores: Scores = { rumble: 0, highfreq: 0, speech: 0, siren: 0 };
  private label = 'Model yükleniyor…';
  private labelScore = 0;
  private stopped = false;
  private fft?: Uint8Array;

  constructor(private cb: Callbacks) {}

  /** Mikrofonu başlatır (izin yoksa hata fırlatır). Model arka planda yüklenir. */
  async start(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    this.ctx = new Ctx({ sampleRate: 16000 });
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.7;
    src.connect(this.analyser);
    this.fft = new Uint8Array(this.analyser.frequencyBinCount);

    this.proc = this.ctx.createScriptProcessor(4096, 1, 1);
    this.proc.onaudioprocess = (e) => {
      const d = e.inputBuffer.getChannelData(0);
      this.buf.copyWithin(0, d.length);
      this.buf.set(d, WIN - d.length);
      this.filled = Math.min(WIN, this.filled + d.length);
    };
    const mute = this.ctx.createGain();
    mute.gain.value = 0;
    src.connect(this.proc);
    this.proc.connect(mute);
    mute.connect(this.ctx.destination);

    this.timer = window.setInterval(() => this.tick(), 500);
    void this.loadModel();
  }

  private async loadModel() {
    try {
      const mp = await import('@mediapipe/tasks-audio');
      const fileset = await mp.FilesetResolver.forAudioTasks(WASM_URL);
      const create = mp.AudioClassifier.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_URL },
        maxResults: -1,
      });
      const timeout = new Promise<never>((_, rej) => setTimeout(() => rej(new Error('zaman aşımı')), 25000));
      this.clf = await Promise.race([create, timeout]);
      if (this.stopped) {
        this.clf?.close?.();
        this.clf = null;
        return;
      }
      this.label = 'Dinleniyor…';
      this.cb.onMode('ai');
    } catch (err) {
      console.warn('[SESKOR] MediaPipe YAMNet yüklenemedi, yalnızca dB ölçümü:', err);
      this.clf = null;
      this.label = 'Sınıflandırıcı kullanılamıyor (yalnızca dB ölçümü)';
      this.cb.onMode('mic');
    }
  }

  getSpectrum(): Uint8Array | null {
    if (!this.analyser || !this.fft) return null;
    this.analyser.getByteFrequencyData(this.fft as any);
    return this.fft;
  }

  private tick() {
    if (!this.analyser) return;
    const td = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(td);
    let sum = 0;
    for (let i = 0; i < td.length; i++) sum += td[i] * td[i];
    const rms = Math.sqrt(sum / td.length) || 1e-6;
    const db = Math.min(120, Math.max(25, 20 * Math.log10(rms) + 90));

    if (this.clf && this.filled >= WIN) {
      try {
        const res = this.clf.classify(this.buf.slice(), 16000);
        const cats = res?.[res.length - 1]?.classifications?.[0]?.categories ?? [];
        this.scores = mapCategories(cats);
        if (cats.length) {
          const top = [...cats].sort((a: any, b: any) => b.score - a.score)[0];
          this.label = top.categoryName;
          this.labelScore = top.score;
        }
      } catch (e) {
        console.warn('[SESKOR] sınıflandırma hatası', e);
      }
    }
    const frame: Frame = { db, label: this.label, labelScore: this.labelScore, scores: this.scores };
    this.cb.onFrame(frame);
    if (this.clf) {
      const s = this.scores;
      if (s.siren > 0.4) this.cb.onTrigger('siren', frame);
    }
  }

  stop() {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.proc?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close().catch(() => undefined);
    try {
      this.clf?.close?.();
    } catch {
      /* yoksay */
    }
    this.clf = null;
  }
}


// ---- Simülasyon yardımcıları (mikrofon / model yokken) ----
export function simScores(kind: Scenario, t: number): Scores {
  const j = () => Math.random() * 0.06;
  const s: Scores = { rumble: 0.12 + j(), highfreq: 0.03 + j(), speech: 0.08 + j(), siren: 0.02 + j() };
  const wob = 0.04 * Math.sin(t * 3);
  if (kind === 'rumble') s.rumble = 0.9 + wob;
  if (kind === 'highfreq') { s.highfreq = 0.92 + wob; s.rumble = 0.2; }
  if (kind === 'speech') { s.speech = 0.88 + wob; s.rumble = 0.2; }
  if (kind === 'siren') { s.siren = 0.95 + wob; s.rumble = 0.2; }
  return s;
}

export function synthSpectrum(kind: Scenario, t: number, n = 128): Uint8Array {
  const out = new Uint8Array(n);
  const binHz = 8000 / n;
  const peak = (f: number, c: number, w: number, a: number) => a * Math.exp(-Math.pow((f - c) / w, 2));
  for (let i = 0; i < n; i++) {
    const f = i * binHz;
    let v = 55 * Math.exp(-f / 2500) + Math.random() * 12;
    if (kind === 'idle') v += peak(f, 120, 120, 30);
    if (kind === 'rumble') v += peak(f, 150, 120, 190) + peak(f, 300, 120, 80);
    if (kind === 'highfreq') v += peak(f, 1850, 90, 190) + peak(f, 2300, 100, 160) + peak(f, 2750, 100, 120);
    if (kind === 'speech') v += peak(f, 500, 160, 120 + 40 * Math.sin(t * 5)) + peak(f, 1500, 260, 90) + peak(f, 2500, 300, 50);
    if (kind === 'siren') {
      const c = 1075 + 425 * Math.sin(t * 3.1);
      v += peak(f, c, 60, 200) + peak(f, c * 2, 90, 90);
    }
    out[i] = Math.max(0, Math.min(255, v));
  }
  return out;
}
