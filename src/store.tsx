import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { SENSORS, sensorById } from './data/mockData';
import { AudioEngine, decideAnc, type DetectKind, type Frame, type Scenario } from './utils/audioClassifier';

/** ANC Laboratuvarı'nda yapılan son gerçek ölçümün özeti (Dashboard ve Sağlık sayfası kullanır). */
export interface LabSummary {
  label: string;
  mode: string;
  ancOnlyDb: number; // aktif Pencere ANC'nin sınıf içi seviyeye katkısı (dB)
  passiveDb: number; // çift cam / cephe pasif yalıtımı (dB)
  totalDb: number; // dış gürültüye göre toplam azalma (dB)
  lowBandDb: number; // 80–400 Hz ANC katkısı
  highBandDb: number; // 1–4 kHz ANC katkısı
  at: number;
}

export interface Toast { id: number; msg: string; kind: 'info' | 'warn' | 'ok' | 'danger' }
export type MicMode = 'off' | 'loading' | 'ai' | 'mic';
export interface Point { t: string; db: number }

interface Store {
  levels: Record<string, number>;
  history: Record<string, Point[]>;
  selectedId: string;
  setSelectedId: (id: string) => void;
  toasts: Toast[];
  toast: (msg: string, kind?: Toast['kind']) => void;
  scenario: Scenario;
  runScenario: (k: DetectKind) => void;
  triggerSiren: () => void;
  sirenActive: boolean;
  examMode: boolean;
  setExamMode: (v: boolean) => void;
  lab: LabSummary | null;
  setLab: (l: LabSummary | null) => void;
  ancSavingDb: number;
  ancSavingPct: number;
  micMode: MicMode;
  micFrame: Frame | null;
  startMic: () => Promise<void>;
  stopMic: () => void;
  getSpectrum: () => Uint8Array | null;
}

const Ctx = createContext<Store | null>(null);
export const useStore = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('Store yok');
  return c;
};

const KEY = 'seskor-state-v2';
function load(): { lab?: LabSummary | null; examMode?: boolean } | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* bozuk veri */ }
  return null;
}

let counter = 1;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export function StoreProvider({ children }: { children: ReactNode }) {
  const saved = useMemo(load, []);
  const [lab, setLabState] = useState<LabSummary | null>(saved?.lab ?? null);
  const [examMode, setExamModeState] = useState<boolean>(saved?.examMode ?? true);
  const [levels, setLevels] = useState<Record<string, number>>(() => Object.fromEntries(SENSORS.map((s) => [s.id, s.base])));
  const [history, setHistory] = useState<Record<string, Point[]>>({});
  const [selectedId, setSelectedId] = useState(SENSORS[1].id);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [scenario, setScenario] = useState<Scenario>('idle');
  const [scenarioSensor, setScenarioSensor] = useState(SENSORS[1].id);
  const [sirenUntil, setSirenUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [micMode, setMicMode] = useState<MicMode>('off');
  const [micFrame, setMicFrame] = useState<Frame | null>(null);

  const engine = useRef<AudioEngine | null>(null);
  const scenarioTimer = useRef<number | undefined>(undefined);
  const lastTrigger = useRef(0);
  const micRef = useRef<Frame | null>(null);
  const selRef = useRef(selectedId);
  selRef.current = selectedId;
  const scenRef = useRef({ scenario, scenarioSensor });
  scenRef.current = { scenario, scenarioSensor };

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify({ lab, examMode })); } catch { /* kota */ }
  }, [lab, examMode]);

  const setLab = useCallback((l: LabSummary | null) => setLabState(l), []);
  const setExamMode = useCallback((v: boolean) => setExamModeState(v), []);

  const toast = useCallback((msg: string, kind: Toast['kind'] = 'info') => {
    const id = counter++;
    setToasts((t) => [...t.slice(-3), { id, msg, kind }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);

  const sirenActive = now < sirenUntil;

  // Sensör simülasyon döngüsü
  useEffect(() => {
    let tt = 0;
    const id = window.setInterval(() => {
      tt += 1;
      const n = Date.now();
      setNow(n);
      const label = new Date(n).toLocaleTimeString('tr-TR');
      const { scenario: sc, scenarioSensor: ss } = scenRef.current;
      const scDb: Record<string, number> = { rumble: 72, highfreq: 98, speech: 70, siren: 103 };
      const next: Record<string, number> = {};
      SENSORS.forEach((s, i) => {
        let v = s.base + 3 * Math.sin(tt / 6 + i * 1.7) + rnd(-1.5, 1.5);
        if (sc !== 'idle' && s.id === ss) v = scDb[sc] + rnd(-1.2, 1.2);
        if (micRef.current && s.id === selRef.current) v = micRef.current.db;
        next[s.id] = Math.round(v * 10) / 10;
      });
      setLevels(next);
      setHistory((h) => {
        const out: Record<string, Point[]> = {};
        SENSORS.forEach((s) => { out[s.id] = [...(h[s.id] ?? []), { t: label, db: next[s.id] }].slice(-60); });
        return out;
      });
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const triggerSiren = useCallback(() => {
    const t = Date.now();
    setSirenUntil(t + 12000);
    setNow(t);
    toast('ACİL DURUM SİRENİ: ANC otomatik BYPASS (şeffaf mod) moduna alındı.', 'danger');
  }, [toast]);

  const runScenario = useCallback((k: DetectKind) => {
    const sensorId = selRef.current;
    setScenario(k);
    setScenarioSensor(sensorId);
    window.clearTimeout(scenarioTimer.current);
    scenarioTimer.current = window.setTimeout(() => setScenario('idle'), 9000);
    const zone = sensorById(sensorId).name;
    const base = { rumble: 0.9, highfreq: 0.92, speech: 0.88, siren: 0.95 }[k];
    const d = decideAnc({ rumble: 0, highfreq: 0, speech: 0, siren: 0, [k]: base }, examMode);
    toast(`${zone}: ${d.title}`, k === 'siren' ? 'danger' : k === 'highfreq' ? 'warn' : 'ok');
    if (k === 'siren') triggerSiren();
  }, [examMode, toast, triggerSiren]);

  const handleDetect = useCallback((k: DetectKind) => {
    const t = Date.now();
    if (t - lastTrigger.current < 10000) return;
    lastTrigger.current = t;
    if (k === 'siren') triggerSiren();
  }, [triggerSiren]);

  const stopMic = useCallback(() => {
    engine.current?.stop();
    engine.current = null;
    micRef.current = null;
    setMicFrame(null);
    setMicMode('off');
  }, []);

  const startMic = useCallback(async () => {
    if (engine.current) return;
    setMicMode('loading');
    const e = new AudioEngine({
      onFrame: (f) => { micRef.current = f; setMicFrame(f); },
      onTrigger: handleDetect,
      onMode: (m) => { setMicMode(m); toast(m === 'ai' ? 'MediaPipe YAMNet modeli yüklendi: canlı AI sınıflandırma aktif.' : 'YAMNet yüklenemedi: Simülasyon Modu ile devam ediliyor (yalnızca canlı dB).', m === 'ai' ? 'ok' : 'warn'); },
    });
    engine.current = e;
    try {
      await e.start();
    } catch (err) {
      console.warn('[SESKOR] mikrofon başlatılamadı', err);
      e.stop();
      engine.current = null;
      setMicMode('off');
      toast('Mikrofon kullanılamadı/izin verilmedi: Simülasyon Modu Aktif.', 'warn');
    }
  }, [handleDetect, toast]);

  useEffect(() => () => engine.current?.stop(), []);

  const ancSavingDb = !sirenActive && lab ? Math.max(0, lab.ancOnlyDb) : 0;
  const ancSavingPct = (1 - Math.pow(10, -ancSavingDb / 20)) * 100;

  const value: Store = {
    levels, history, selectedId, setSelectedId, toasts, toast,
    scenario, runScenario, triggerSiren, sirenActive, examMode, setExamMode,
    lab, setLab, ancSavingDb, ancSavingPct,
    micMode, micFrame, startMic, stopMic, getSpectrum: () => engine.current?.getSpectrum() ?? null,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
