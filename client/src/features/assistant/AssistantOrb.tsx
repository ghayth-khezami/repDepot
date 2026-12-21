import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import { Check, Ear, EarOff, Keyboard, Mic, Send, Volume2, VolumeX, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { cn } from '../../lib/cn';
import type { Card, CardField, Lang } from './connection';
import { useAssistant, type Phase } from './useAssistant';
import './assistant.css';

type Stage = 'transcribing' | 'thinking' | 'doing';

const STATUS: Record<Lang, Record<Phase | Stage, string>> = {
  fr: {
    off: 'Touchez l’orbe pour parler',
    sleeping: 'Dites « repDepot »',
    listening: 'Je vous écoute…',
    hearing: 'Je vous écoute…',
    thinking: 'Je réfléchis…',
    transcribing: 'Je comprends…',
    doing: 'J’enregistre…',
    speaking: '',
  },
  ar: {
    off: 'انزل على الكورة باش تحكي',
    sleeping: 'قول « repDepot »',
    listening: 'نسمع فيك…',
    hearing: 'نسمع فيك…',
    thinking: 'نخمم…',
    transcribing: 'قاعد نفهم…',
    doing: 'قاعد نسجل…',
    speaking: '',
  },
  en: {
    off: 'Tap the orb to talk',
    sleeping: 'Say “repDepot”',
    listening: 'Listening…',
    hearing: 'Listening…',
    thinking: 'Thinking…',
    transcribing: 'Understanding…',
    doing: 'Saving…',
    speaking: '',
  },
};

const CONFIRM_Q: Record<Lang, string> = { ar: 'نأكّد؟', fr: 'Je confirme ?', en: 'Shall I confirm?' };

const EXAMPLES = ['زيد ديبوزون جديد', 'Ajoute un client', 'bi3t D-5-19', 'warini el komand'];

function Orb({ phase, stage, big, levelRef }: { phase: Phase; stage?: Stage; big?: boolean; levelRef?: (el: HTMLDivElement | null) => void }) {
  return (
    <div ref={levelRef} className={cn('rd-orb', big && 'is-big')} data-phase={phase} data-stage={phase === 'thinking' ? stage : undefined} aria-hidden>
      <div className="rd-orb__ring" />
      <div className="rd-orb__core" />
      <div className="rd-orb__wave" />
      <div className="rd-orb__wave" />
      <div className="rd-orb__wave" />
      {big && (
        <div className="rd-orb__orbit">
          <span />
          <span />
          <span />
        </div>
      )}
    </div>
  );
}

const SPARKS = ['#fbbf24', '#f472b6', '#22d3ee', '#a78bfa', '#34d399', '#fb7185', '#facc15', '#60a5fa'];

function SuccessBurst() {
  return (
    <div className="rd-success" role="img" aria-label="Fait">
      {SPARKS.map((c, i) => (
        <span key={c} className="rd-success__spark" style={{ '--a': `${i * 45}deg`, '--spark': c } as CSSProperties} />
      ))}
      <div className="rd-success__disc" />
      <svg viewBox="0 0 24 24" className="absolute inset-0 m-auto h-9 w-9" fill="none" stroke="white" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    </div>
  );
}

/** One field as a chip: filled (white), missing (dashed), being asked (pulsing). Tap to type it. */
function Chip({ field, asking, onEdit }: { field: CardField; asking: boolean; onEdit: (value: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(field.value ?? '');
  useEffect(() => setValue(field.value ?? ''), [field.value]);
  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    setEditing(false);
    if (value.trim() && value.trim() !== field.value) onEdit(value.trim());
  };
  if (editing) {
    return (
      <form onSubmit={submit} className="flex items-center gap-1 rounded-2xl bg-white px-2 py-1 shadow-lg">
        <span className="text-[11px] font-extrabold text-bd-violet-strong">{field.label}</span>
        <input
          autoFocus
          dir="auto"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => submit()}
          className="w-36 bg-transparent text-[14px] font-bold text-slate-900 outline-none"
        />
      </form>
    );
  }
  const filled = Boolean(field.value);
  return (
    <button
      type="button"
      disabled={field.readonly}
      onClick={() => setEditing(true)}
      className={cn(
        'rd-pop flex max-w-full items-baseline gap-1.5 rounded-2xl px-3 py-1.5 text-start transition',
        filled ? 'bg-white/95 text-slate-900 shadow-md' : 'border border-dashed border-white/60 bg-white/10 text-white',
        asking && 'rd-chip-asking',
        !field.readonly && 'hover:scale-[1.03]',
      )}
    >
      <span className={cn('shrink-0 text-[11px] font-extrabold uppercase tracking-wide', filled ? 'text-bd-violet-strong' : 'text-white/80')}>{field.label}</span>
      <span dir="auto" className="truncate text-[14px] font-bold">
        {field.value ?? (asking ? '…' : '?')}
      </span>
    </button>
  );
}

function DraftCard({ card, onEdit }: { card: Card; onEdit: (name: string, value: string) => void }) {
  return (
    <section className="rd-caption flex w-full max-w-[640px] flex-col items-center gap-2" aria-label={card.title}>
      <p className="text-[12px] font-extrabold uppercase tracking-[0.18em] text-white/75">{card.title}</p>
      <div className="flex flex-wrap justify-center gap-1.5">
        {card.fields.map((f) => (
          <Chip key={f.name} field={f} asking={card.asking === f.name} onEdit={(v) => onEdit(f.name, v)} />
        ))}
      </div>
    </section>
  );
}

/**
 * repDepot — the back office's own voice assistant (derja / français / English). A small orb on every
 * admin screen; « repDepot » (wake listening on), a click or Ctrl+Space opens the full-screen assistant.
 */
export default function AssistantOrb() {
  const { token, isAdmin } = useAuth();
  if (!isAdmin) return null;
  return <Assistant token={token} />;
}

function Assistant({ token }: { token: string | null }) {
  const a = useAssistant(token);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const [celebrate, setCelebrate] = useState(false);
  const setLevelEl = (el: HTMLDivElement | null) => {
    a.levelRef.current = el;
  };

  const reply = a.reply;
  const lang: Lang = reply?.lang ?? 'fr';
  const lastMe = useMemo(() => [...a.bubbles].reverse().find((b) => b.from === 'me'), [a.bubbles]);
  const lastBot = useMemo(() => [...a.bubbles].reverse().find((b) => b.from !== 'me'), [a.bubbles]);
  const card = reply && (reply.state === 'asking' || reply.state === 'choosing' || reply.state === 'confirming') ? reply.card : null;
  const busy = a.phase === 'thinking';
  const status = a.status === 'refused' ? 'Accès refusé' : a.status !== 'online' ? '…' : STATUS[lang][busy ? a.stage : a.phase];

  // success: burst, then the assistant gets out of the way (Siri-like)
  useEffect(() => {
    if (!a.success) return;
    setCelebrate(true);
    const t = window.setTimeout(() => setCelebrate(false), 1800);
    return () => window.clearTimeout(t);
  }, [a.success]);
  useEffect(() => {
    if (!a.open || reply?.state !== 'done' || a.phase === 'speaking' || a.phase === 'thinking' || typing) return;
    const t = window.setTimeout(a.close, 3500);
    return () => window.clearTimeout(t);
  }, [a.open, a.close, reply, a.phase, typing]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    a.sendText(text);
    setText('');
  };

  return (
    <>
      {/* launcher: always there, above the page's own "+" button */}
      {!a.open && (
        <button
          type="button"
          onClick={() => a.activate(false)}
          className="bd-focus fixed bottom-[calc(10.5rem+env(safe-area-inset-bottom))] right-4 z-40 rounded-full md:bottom-[6.75rem] md:right-8"
          aria-label="Ouvrir l’assistant repDepot (Ctrl+Espace)"
          title="repDepot — Ctrl+Espace"
        >
          <Orb phase={a.phase} levelRef={setLevelEl} />
        </button>
      )}

      {a.open && (
        <div key={a.woke} ref={setLevelEl} role="dialog" aria-modal="true" aria-label="Assistant repDepot" data-dictation="off" className="fixed inset-0 z-[70]">
          <div className="rd-veil absolute inset-0" onClick={a.close} />
          <div className="rd-aurora" />

          {/* controls */}
          <div className="rd-stage absolute right-3 top-3 flex items-center gap-1 rounded-full bg-black/25 p-1 backdrop-blur md:right-6 md:top-5">
            <IconButton label={a.muted ? 'Réponses vocales coupées' : 'Réponses vocales'} onClick={a.toggleMute} active={!a.muted}>
              {a.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </IconButton>
            <IconButton label={a.wakeEnabled ? 'Écoute « repDepot » activée' : 'Activer l’écoute « repDepot »'} onClick={() => void a.toggleWake()} active={a.wakeEnabled}>
              {a.wakeEnabled ? <Ear size={18} /> : <EarOff size={18} />}
            </IconButton>
            <IconButton label="Écrire" onClick={() => setTyping((t) => !t)} active={typing}>
              <Keyboard size={18} />
            </IconButton>
            <IconButton label="Fermer (Échap)" onClick={a.close}>
              <X size={18} />
            </IconButton>
          </div>

          <div className="rd-stage pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-4 px-4 pb-[calc(1.75rem+env(safe-area-inset-bottom))] text-center">
            <div className="pointer-events-auto flex w-full max-w-[680px] flex-col items-center gap-3">
              {/* what I said */}
              {lastMe && (
                <p key={`me-${lastMe.id}`} dir="auto" className="rd-caption line-clamp-2 text-[15px] font-semibold text-white/70">
                  « {lastMe.text} »
                </p>
              )}

              {/* what the assistant says / is doing */}
              {celebrate && <SuccessBurst />}
              {busy ? (
                <p className="rd-shimmer text-[22px] font-black md:text-[26px]">{status}</p>
              ) : lastBot ? (
                <p key={`bot-${lastBot.id}`} dir="auto" className={cn('rd-caption text-[21px] font-black leading-snug md:text-[26px]', lastBot.from === 'error' ? 'text-rose-200' : 'text-white')}>
                  {/* the card already shows every field: the summary sentence is only spoken */}
                  {reply?.state === 'confirming' && card && lastBot.from === 'bot' ? CONFIRM_Q[lang] : lastBot.text}
                </p>
              ) : (
                <div className="rd-caption flex flex-col items-center gap-2">
                  <p className="text-[22px] font-black text-white md:text-[26px]">Je vous écoute. Derja, français ou anglais.</p>
                  <div className="flex flex-wrap justify-center gap-1.5">
                    {EXAMPLES.map((ex) => (
                      <button key={ex} type="button" dir="auto" onClick={() => a.sendText(ex)} className="rounded-full bg-white/15 px-3 py-1 text-[13px] font-bold text-white hover:bg-white/25">
                        {ex}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {card && !busy && <DraftCard card={card} onEdit={a.editField} />}

              {!busy && reply?.state === 'choosing' && reply.options && (
                <div className="flex flex-wrap justify-center gap-2">
                  {reply.options.map((o, i) => (
                    <button key={o.id} type="button" dir="auto" onClick={() => a.choose(o.id, o.label)} className="rd-pop rounded-full bg-white px-4 py-2 text-[14px] font-extrabold text-bd-violet-strong shadow-lg hover:scale-105" style={{ animationDelay: `${i * 60}ms` }}>
                      {i + 1}. {o.label}
                    </button>
                  ))}
                </div>
              )}

              {!busy && reply?.state === 'confirming' && (
                <div className="flex gap-2">
                  <button type="button" onClick={() => a.choose('confirm')} className="rd-pop inline-flex items-center gap-2 rounded-full bg-gradient-to-br from-emerald-400 to-emerald-600 px-6 py-3 text-[16px] font-black text-white shadow-[0_12px_30px_rgba(5,150,105,0.45)] hover:scale-105">
                    <Check size={20} strokeWidth={3} /> {lang === 'ar' ? 'أكد' : lang === 'en' ? 'Confirm' : 'Confirmer'}
                  </button>
                  <button type="button" onClick={() => a.choose('cancel')} className="rd-pop inline-flex items-center gap-2 rounded-full bg-white/15 px-5 py-3 text-[16px] font-extrabold text-white hover:bg-white/25">
                    <X size={18} /> {lang === 'ar' ? 'بطّل' : lang === 'en' ? 'Cancel' : 'Annuler'}
                  </button>
                </div>
              )}
            </div>

            {/* the orb: tap to talk / stop */}
            <button type="button" onClick={a.toggleListen} disabled={!a.speech} className="pointer-events-auto mt-1 rounded-full disabled:opacity-60" aria-label={a.phase === 'listening' || a.phase === 'hearing' ? 'Arrêter l’écoute' : 'Parler'}>
              <Orb phase={a.phase} stage={a.stage} big />
            </button>
            <p className="-mt-1 min-h-[18px] text-[13px] font-bold text-white/75" aria-live="polite">
              {busy ? '' : a.micError ?? status}
            </p>

            {typing && (
              <form onSubmit={submit} className="rd-pop pointer-events-auto flex w-full max-w-[560px] items-center gap-2 rounded-full bg-white/95 p-1.5 shadow-2xl">
                <Mic size={18} className="ml-2 shrink-0 text-bd-violet" aria-hidden />
                <input
                  autoFocus
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  dir="auto"
                  maxLength={500}
                  placeholder="Écrivez votre demande…"
                  className="min-w-0 flex-1 bg-transparent px-1 text-[15px] font-semibold text-slate-900 outline-none"
                  aria-label="Message pour repDepot"
                />
                <button type="submit" disabled={!text.trim()} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-grad-violet-strong text-white disabled:opacity-40" aria-label="Envoyer">
                  <Send size={17} />
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function IconButton({ label, onClick, active, children }: { label: string; onClick: () => void; active?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label} aria-pressed={active} className={cn('grid h-9 w-9 place-items-center rounded-full transition hover:bg-white/20', active ? 'text-white' : 'text-white/60')}>
      {children}
    </button>
  );
}
