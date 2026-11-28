import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, WifiOff } from 'lucide-react';
import { getNetState, onNetState, type NetState } from '../lib/network';
import { cn } from '../lib/cn';

/**
 * Top banner when the connection is lost or unstable: the user knows it is the internet, not the app,
 * and that it will resume by itself. « Connexion rétablie » for a moment when it comes back.
 */
export default function ConnectionBanner() {
  const [state, setState] = useState<NetState>(getNetState);
  const [back, setBack] = useState(false);
  const prev = useRef(state);

  useEffect(
    () =>
      onNetState((s) => {
        if (s === 'ok' && prev.current !== 'ok') {
          setBack(true);
          window.setTimeout(() => setBack(false), 2500);
        }
        prev.current = s;
        setState(s);
      }),
    [],
  );

  if (state === 'ok' && !back) return null;
  const offline = state === 'offline';
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[120] flex justify-center px-3 pt-[max(0.5rem,env(safe-area-inset-top))]" role="status" aria-live="polite">
      <div
        className={cn(
          'bd-anim-pop pointer-events-auto flex max-w-md items-center gap-2.5 rounded-2xl px-4 py-2.5 text-sm font-extrabold shadow-xl',
          state === 'ok' ? 'bg-emerald-500 text-white' : offline ? 'bg-rose-600 text-white' : 'bg-amber-400 text-amber-950',
        )}
      >
        {state === 'ok' ? (
          <CheckCircle2 size={18} className="shrink-0" aria-hidden />
        ) : offline ? (
          <WifiOff size={18} className="shrink-0" aria-hidden />
        ) : (
          <Loader2 size={18} className="shrink-0 animate-spin" aria-hidden />
        )}
        <span>
          {state === 'ok'
            ? 'Connexion rétablie'
            : offline
              ? 'Pas de connexion Internet — patientez, tout reprendra dès son retour.'
              : 'Connexion Internet lente ou instable — patientez, on réessaie…'}
        </span>
      </div>
    </div>
  );
}
