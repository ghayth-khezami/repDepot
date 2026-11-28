import { Component, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw, WifiOff } from 'lucide-react';
import { isChunkError } from '../lib/network';

interface State {
  error: unknown;
}

/**
 * Instead of a white screen: a clear message.
 *  - network problem (page code not downloaded) → « Problème de connexion Internet », reloads by itself
 *    when the connection comes back;
 *  - anything else → « Une erreur est survenue » + Recharger.
 */
export default class AppErrorBoundary extends Component<{ children: ReactNode; inline?: boolean }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { error };
  }

  componentDidMount() {
    window.addEventListener('online', this.onOnline);
  }

  componentWillUnmount() {
    window.removeEventListener('online', this.onOnline);
  }

  componentDidCatch(error: unknown) {
    console.error('Screen error:', error);
  }

  private onOnline = () => {
    if (this.state.error && this.isNetwork()) window.location.reload();
  };

  private isNetwork() {
    return isChunkError(this.state.error) || !navigator.onLine;
  }

  render() {
    if (!this.state.error) return this.props.children;
    const network = this.isNetwork();
    const Icon = network ? WifiOff : AlertTriangle;
    return (
      <div className={this.props.inline ? 'bd-ui flex min-h-[60vh] items-center justify-center p-6' : 'bd-ui flex min-h-[100dvh] items-center justify-center bg-bd-bg p-6'} role="alert">
        <div className="bd-anim-fade-up w-full max-w-sm rounded-[28px] bg-bd-surface p-6 text-center shadow-card">
          <span className={`mx-auto flex h-16 w-16 items-center justify-center rounded-2xl text-white ${network ? 'bg-amber-500' : 'bg-bd-pink-strong'}`}>
            <Icon size={32} aria-hidden />
          </span>
          <h1 className="mt-4 text-xl font-black text-bd-ink">{network ? 'Problème de connexion Internet' : 'Une erreur est survenue'}</h1>
          <p className="mt-2 text-sm font-semibold text-bd-muted">
            {network
              ? 'La page n’a pas pu se charger. Vérifiez le Wi-Fi ou les données mobiles et patientez : elle s’ouvrira toute seule dès que la connexion revient.'
              : 'Rechargez la page. Si cela recommence, prévenez-nous.'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="bd-focus mt-5 inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-grad-brand px-5 text-[15px] font-extrabold text-white active:scale-[0.98]"
          >
            <RefreshCw size={18} aria-hidden /> {network ? 'Réessayer' : 'Recharger'}
          </button>
        </div>
      </div>
    );
  }
}
