import { Component, useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, Mic, ShieldAlert, Cpu } from 'lucide-react';
import { StoreProvider, useStore } from './store';
import Sidebar, { NAV } from './components/Sidebar';
import Dashboard from './pages/Dashboard';
import AudioAnalysis from './pages/AudioAnalysis';
import AncSimulator from './pages/AncSimulator';
import HealthAnalysis from './pages/HealthAnalysis';

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (this.state.error) {
      return (
        <div className="card p-6 border-red-300 bg-red-50 text-red-900 space-y-3">
          <div className="font-bold text-base">Sayfa oluşturulurken bir hata oluştu</div>
          <pre className="text-xs bg-white p-3 rounded border border-red-200 overflow-auto">{this.state.error.message}</pre>
          <button className="btn btn-primary" onClick={() => this.setState({ error: null })}>Yeniden Dene</button>
        </div>
      );
    }
    return this.props.children;
  }
}

function useHashPath() {
  const get = () => (window.location.hash.replace(/^#/, '') || '/');
  const [p, setP] = useState(get);
  useEffect(() => {
    const h = () => setP(get());
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  return p;
}

export function SirenBanner() {
  const { sirenActive } = useStore();
  if (!sirenActive) return null;
  return (
    <div className="siren-banner no-print text-white px-5 py-3 flex items-center gap-3 font-bold text-sm shadow-lg" role="alert">
      <ShieldAlert size={22} className="shrink-0" />
      <span>ACİL DURUM SİRENİ ALGILANDI: ANC güvenlik için otomatik BYPASS (şeffaf mod) moduna alındı.</span>
    </div>
  );
}

function Shell() {
  const path = useHashPath();
  const { micMode, toasts } = useStore();
  const current = NAV.find((n) => n.path === path)?.path ?? '/anc-lab';
  const Page = { '/anc-lab': AncSimulator, '/genel-bakis': Dashboard, '/ses-bypass': AudioAnalysis, '/saglik-analizi': HealthAnalysis }[current]!;
  const ai = micMode === 'ai';
  return (
    <div className="flex min-h-screen bg-surface">
      <Sidebar current={current} />
      <div className="flex-1 flex flex-col min-w-0">
        <div className="sticky top-0 z-20">
          <SirenBanner />
          <header className="no-print flex items-center justify-between px-6 py-3 bg-white border-b border-slate-200">
            <h1 className="font-bold text-slate-800">{NAV.find((n) => n.path === current)?.label}</h1>
            <div className="flex items-center gap-2">
              {micMode === 'loading' && <span className="badge bg-blue-100 text-blue-800 text-xs font-semibold px-2.5 py-1 rounded-full flex items-center gap-1"><Cpu size={13} /> Model yükleniyor…</span>}
              {ai ? (
                <span className="bg-emerald-100 text-emerald-800 text-xs font-semibold px-2.5 py-1 rounded-full flex items-center gap-1"><Mic size={13} /> MediaPipe YAMNet Canlı</span>
              ) : (
                <span className="bg-amber-100 text-amber-800 text-xs font-semibold px-2.5 py-1 rounded-full flex items-center gap-1"><AlertTriangle size={13} /> Simülasyon Modu Aktif</span>
              )}
            </div>
          </header>
        </div>
        <main className="flex-1 p-6 bg-surface min-w-0">
          <ErrorBoundary key={current}><Page /></ErrorBoundary>
        </main>
      </div>
      <div className="no-print fixed bottom-4 right-4 z-[3000] space-y-2 w-80">
        {toasts.map((t) => (
          <div key={t.id} className={`toast-in text-sm text-white px-4 py-3 rounded-lg shadow-lg ${t.kind === 'danger' ? 'bg-red-600' : t.kind === 'warn' ? 'bg-amber-600' : t.kind === 'ok' ? 'bg-teal2' : 'bg-slate-800'}`}>{t.msg}</div>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}

