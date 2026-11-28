import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

/**
 * Shown while the app checks the session (instead of a white screen). After a few seconds without an
 * answer it says the connection is slow; offline it says so.
 */
export default function BootScreen() {
  const [slow, setSlow] = useState(false);
  const [offline, setOffline] = useState(() => !navigator.onLine);
  useEffect(() => {
    const t = window.setTimeout(() => setSlow(true), 4000);
    const off = () => setOffline(true);
    const on = () => setOffline(false);
    window.addEventListener('offline', off);
    window.addEventListener('online', on);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('offline', off);
      window.removeEventListener('online', on);
    };
  }, []);

  return (
    <div className="bd-ui flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-bd-bg p-6 text-center" role="status" aria-live="polite">
      <img src="/app-icon-192.png" alt="" className="h-[76px] w-[76px] rounded-[22px] shadow-glow-violet motion-safe:animate-pulse" />
      <p className="text-xl font-black text-bd-ink">BÉBÉ-DÉPÔT</p>
      <span className="bd-dots text-bd-violet" aria-hidden>
        <span />
        <span />
        <span />
      </span>
      {offline || slow ? (
        <p className={`bd-anim-pop flex max-w-xs items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-extrabold ${offline ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-900'}`}>
          {offline ? <WifiOff size={16} className="shrink-0" aria-hidden /> : null}
          {offline ? 'Pas de connexion Internet. L’application s’ouvrira dès son retour.' : 'La connexion Internet est lente… patientez quelques secondes.'}
        </p>
      ) : (
        <p className="text-sm font-bold text-bd-muted">Chargement…</p>
      )}
    </div>
  );
}
