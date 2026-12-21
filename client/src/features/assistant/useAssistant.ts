import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { baseApi } from '../../store/api/baseApi';
import { Endpointer, Microphone } from './audio';
import { AssistantLink, type Lang, type LinkStatus, type Reply, type ServerMessage } from './connection';

/**
 * off       mic closed (typed commands still work while the panel is open)
 * sleeping  mic open, waiting for « repDepot »
 * listening waiting for a command
 * hearing   the admin is talking
 * thinking  transcribing / working
 * speaking  the assistant answers aloud (mic ignored meanwhile)
 */
export type Phase = 'off' | 'sleeping' | 'listening' | 'hearing' | 'thinking' | 'speaking';

export interface Bubble {
  id: number;
  from: 'me' | 'bot' | 'error';
  text: string;
}

const WAKE_KEY = 'bd-assistant-wake';
const MUTE_KEY = 'bd-assistant-muted';
const LISTEN_TIMEOUT_MS = 12_000; // nobody talks after opening: back to sleep, the mic is not left open
const MAX_BUBBLES = 30;
type Tag = Parameters<typeof baseApi.util.invalidateTags>[0][number];

const readFlag = (key: string) => {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
};
const writeFlag = (key: string, on: boolean) => {
  try {
    localStorage.setItem(key, on ? '1' : '0');
  } catch {
    /* private mode */
  }
};

const VOICE_LANG: Record<Lang, string> = { ar: 'ar', fr: 'fr', en: 'en' };

function speakText(text: string, lang: Lang, done: () => void): () => void {
  const synth = window.speechSynthesis;
  const voice = synth?.getVoices().find((v) => v.lang.toLowerCase().startsWith(VOICE_LANG[lang]));
  if (!synth || !voice) {
    done();
    return () => {};
  }
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = lang === 'ar' ? 1 : 1.06;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    window.clearTimeout(timer);
    done();
  };
  u.onend = finish;
  u.onerror = finish;
  const timer = window.setTimeout(finish, 1500 + text.length * 80); // some browsers never fire onend
  synth.speak(u);
  return () => {
    finished = true;
    window.clearTimeout(timer);
    synth.cancel();
  };
}

/** Short rising chime when the assistant wakes up (WebAudio, no file to load). */
function chime() {
  try {
    const ctx = new AudioContext();
    const now = ctx.currentTime;
    [660, 990].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + i * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.12, now + i * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.09 + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.25);
    });
    window.setTimeout(() => void ctx.close(), 600);
  } catch {
    /* no audio output */
  }
}

export function useAssistant(token: string | null) {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>('off');
  const [status, setStatus] = useState<LinkStatus>('offline');
  const [speech, setSpeech] = useState(true);
  const [wakeEnabled, setWakeEnabled] = useState(() => readFlag(WAKE_KEY));
  const [muted, setMuted] = useState(() => readFlag(MUTE_KEY));
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [reply, setReply] = useState<Reply | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [woke, setWoke] = useState(0); // increments on each wake: replays the entrance animation
  /** what the server is doing while phase = thinking (the orb shows a different animation) */
  const [stage, setStage] = useState<'transcribing' | 'thinking' | 'doing'>('thinking');
  /** increments when an action succeeded: plays the success burst */
  const [success, setSuccess] = useState(0);

  const levelRef = useRef<HTMLElement | null>(null);
  const state = useRef({ open, phase, wakeEnabled, muted });
  state.current = { open, phase, wakeEnabled, muted };
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const stopSpeaking = useRef<() => void>(() => {});
  const listenTimer = useRef<number | undefined>();
  const bubbleId = useRef(0);
  const replyRef = useRef<Reply | null>(null);

  const addBubble = useCallback((from: Bubble['from'], text: string) => {
    bubbleId.current += 1;
    const id = bubbleId.current;
    setBubbles((prev) => [...prev.slice(-(MAX_BUBBLES - 1)), { id, from, text }]);
  }, []);

  // ── the three long-lived objects: socket, endpointer, microphone ──
  const handlers = useRef<{ onMessage: (m: ServerMessage) => void }>({ onMessage: () => {} });
  const link = useRef<AssistantLink>();
  if (!link.current) {
    link.current = new AssistantLink(
      () => tokenRef.current,
      (m) => handlers.current.onMessage(m),
      setStatus,
    );
  }
  const endpointer = useRef<Endpointer>();
  if (!endpointer.current) {
    endpointer.current = new Endpointer({
      onStart: () => {
        const mode = endpointer.current!.mode;
        link.current!.send({ type: 'utterance.start', mode });
        if (mode === 'command') {
          window.clearTimeout(listenTimer.current);
          setPhase('hearing');
        }
      },
      onFrame: (pcm) => link.current!.sendAudio(pcm),
      onEnd: () => {
        link.current!.send({ type: 'utterance.end' });
        if (endpointer.current!.mode === 'command') {
          endpointer.current!.setPaused(true); // one request at a time: wait for the answer
          setStage('transcribing');
          setPhase('thinking');
        }
      },
      onCancel: () => {
        link.current!.send({ type: 'utterance.cancel' });
        if (endpointer.current!.mode === 'command') setPhase('listening');
      },
      onLevel: (level) => levelRef.current?.style.setProperty('--rd-level', level.toFixed(3)),
    });
  }
  const mic = useRef<Microphone>();
  if (!mic.current) mic.current = new Microphone((f) => endpointer.current!.push(f));

  const ensureMic = useCallback(async () => {
    if (mic.current!.running) return true;
    try {
      await mic.current!.start();
      setMicError(null);
      return true;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return false; // closed meanwhile
      const denied = err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
      setMicError(denied ? 'Micro refusé : autorisez-le dans le navigateur, ou écrivez votre demande.' : 'Micro indisponible : écrivez votre demande.');
      return false;
    }
  }, []);

  /** Back to rest: waiting for the wake word, or mic closed. */
  const rest = useCallback(() => {
    window.clearTimeout(listenTimer.current);
    if (state.current.wakeEnabled && mic.current!.running) {
      endpointer.current!.setMode('wake');
      endpointer.current!.setPaused(false);
      setPhase('sleeping');
    } else {
      endpointer.current!.setPaused(true);
      mic.current!.stop();
      setPhase('off');
    }
  }, []);

  /** Listen for a command (after a click, the shortcut, the wake word or a question of the assistant). */
  const listen = useCallback(async () => {
    if (!(await ensureMic())) {
      setPhase('off');
      return;
    }
    stopSpeaking.current();
    endpointer.current!.setMode('command');
    endpointer.current!.setPaused(false);
    setPhase('listening');
    window.clearTimeout(listenTimer.current);
    listenTimer.current = window.setTimeout(() => {
      if (state.current.phase === 'listening') rest();
    }, LISTEN_TIMEOUT_MS);
  }, [ensureMic, rest]);

  const activate = useCallback(
    (withChime: boolean) => {
      setOpen(true);
      link.current!.open();
      if (withChime) chime();
      setWoke((n) => n + 1);
      void listen();
    },
    [listen],
  );

  const close = useCallback(() => {
    setOpen(false);
    stopSpeaking.current();
    rest();
    if (!state.current.wakeEnabled) link.current!.close();
  }, [rest]);

  // ── messages from the server ──
  handlers.current.onMessage = (m) => {
    switch (m.type) {
      case 'ready':
        setSpeech(m.speech);
        return;
      case 'wake':
        // a late wake clip must not interrupt a conversation already going on
        if (state.current.open && state.current.phase !== 'sleeping' && state.current.phase !== 'off') return;
        activate(true);
        return;
      case 'transcript':
        addBubble('me', m.text);
        return;
      case 'busy':
        endpointer.current!.setPaused(true);
        // "oui" while confirming: the assistant is now writing to the back office
        setStage(m.stage === 'thinking' && replyRef.current?.state === 'confirming' ? 'doing' : m.stage);
        setPhase('thinking');
        return;
      case 'error':
        addBubble('error', m.message);
        if (state.current.open) void listen();
        else rest();
        return;
      case 'reply': {
        if (m.state === 'done' && replyRef.current?.state === 'confirming') setSuccess((n) => n + 1);
        replyRef.current = m;
        setReply(m);
        addBubble('bot', m.text);
        if (m.refresh.length) dispatch(baseApi.util.invalidateTags(m.refresh as Tag[]));
        if (m.navigate) navigate(m.navigate);
        const followUp = m.state === 'asking' || m.state === 'choosing' || m.state === 'confirming';
        const after = () => {
          if (!state.current.open) rest();
          else if (followUp) void listen();
          else rest();
        };
        if (state.current.muted) {
          after();
          return;
        }
        endpointer.current!.setPaused(true);
        setPhase('speaking');
        stopSpeaking.current = speakText(m.text, m.lang, after);
        return;
      }
      default:
    }
  };

  // ── actions from the panel ──
  const sendText = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      link.current!.open();
      if (!link.current!.send({ type: 'text', text: clean })) {
        addBubble('error', 'Connexion à l’assistant en cours… réessayez dans un instant.');
        return;
      }
      addBubble('me', clean);
      stopSpeaking.current();
      endpointer.current!.setPaused(true);
      setStage(replyRef.current?.state === 'confirming' ? 'doing' : 'thinking');
      setPhase('thinking');
    },
    [addBubble],
  );

  const choose = useCallback((value: string, label?: string) => {
    if (label) addBubble('me', label);
    stopSpeaking.current();
    if (link.current!.send({ type: 'choice', value })) {
      setStage(value === 'confirm' ? 'doing' : 'thinking');
      setPhase('thinking');
    }
  }, [addBubble]);

  const editField = useCallback((name: string, value: string) => {
    stopSpeaking.current();
    if (link.current!.send({ type: 'field', name, value })) {
      setStage('thinking');
      setPhase('thinking');
    }
  }, []);

  const toggleWake = useCallback(async () => {
    const next = !state.current.wakeEnabled;
    writeFlag(WAKE_KEY, next);
    setWakeEnabled(next);
    state.current.wakeEnabled = next;
    if (next) {
      link.current!.open();
      if ((await ensureMic()) && !state.current.open) rest();
    } else if (!state.current.open) {
      rest();
      link.current!.close();
    }
  }, [ensureMic, rest]);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      writeFlag(MUTE_KEY, !m);
      if (!m) stopSpeaking.current();
      return !m;
    });
  }, []);

  const toggleListen = useCallback(() => {
    const p = state.current.phase;
    if (p === 'listening' || p === 'hearing') rest();
    else activate(false);
  }, [activate, rest]);

  // Wake listening survives reloads (the browser remembers the mic permission). An AudioContext created
  // without a click may start suspended: the first click anywhere resumes it.
  useEffect(() => {
    if (!readFlag(WAKE_KEY) || !token) return;
    link.current!.open();
    void ensureMic().then((ok) => ok && !state.current.open && rest());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(token)]);

  // New JWT (login / refresh): the server checks it again.
  useEffect(() => {
    if (token) link.current!.reauth();
  }, [token]);

  // Ctrl+Space (or ⌘+Space is the OS search on macOS, so Ctrl only) opens / closes the assistant.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (state.current.open) close();
        else activate(false);
      } else if (e.key === 'Escape' && state.current.open) {
        close();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activate, close]);

  useEffect(
    () => () => {
      stopSpeaking.current();
      window.clearTimeout(listenTimer.current);
      mic.current?.stop();
      link.current?.close();
    },
    [],
  );

  return {
    open,
    phase,
    status,
    speech,
    wakeEnabled,
    muted,
    bubbles,
    reply,
    micError,
    woke,
    stage,
    success,
    levelRef,
    activate,
    close,
    sendText,
    choose,
    editField,
    toggleWake,
    toggleMute,
    toggleListen,
    reset: () => {
      link.current!.send({ type: 'reset' });
      replyRef.current = null;
      setReply(null);
    },
  };
}
