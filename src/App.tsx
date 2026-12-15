import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch, getPasscode, setPasscode } from './api';
import { addConnection, loadConnections, removeConnection, saveConnections, type Connection } from './connections';
import { Board } from './hud/Board';
import { Chat, type ChatLine } from './hud/Chat';
import { Meter, Panel } from './hud/charts';
import { Music } from './hud/Music';
import { Connections, type Status } from './hud/Connections';
import { Core, type Phase, type Signals } from './hud/Core';
import { TAB_ICONS, Tabs, type TabDef } from './hud/Tabs';
import { estimateCost, type VoiceProvider } from './hud/stats';
import { answerLine } from './hud/chatline';
import { describeKept, loadKept, packKept, saveKept, takeServerKept } from './hud/kept';
import { Memory } from './hud/Memory';
import { MAX_KEPT, parseVisual, placeCard, type Card } from './hud/visual';
import { streamReply } from './loop/brain';
import { createConversation, type Turn } from './loop/conversation';
import { demoAudio, demoEars, demoLevels, demoPlay, demoReply } from './loop/demo';
import type { Ears, EarsHandlers } from './loop/ears';
import { createPlayer } from './loop/player';
import { SILENCE_SECS } from './loop/timing';

// A standalone demo file sets this flag before the page loads; it has no address to add ?demo to.
const PINNED_DEMO = Boolean((window as { __ATLAS_DEMO__?: boolean }).__ATLAS_DEMO__);
const DEMO = PINNED_DEMO || new URLSearchParams(window.location.search).has('demo');
// The monthly ceiling from the design; the cost panel measures the projection against it.
const BUDGET_USD = 20;
type View = 'atlas' | 'memory' | 'connections' | 'cost' | 'system';
const VIEWS: Array<TabDef<View>> = [
  { id: 'atlas', label: 'Atlas', icon: TAB_ICONS.atlas },
  { id: 'memory', label: 'Memory', icon: TAB_ICONS.memory },
  { id: 'connections', label: 'Connections', icon: TAB_ICONS.connections },
  { id: 'cost', label: 'Cost', icon: TAB_ICONS.cost },
  { id: 'system', label: 'System', icon: TAB_ICONS.system },
];
const PHASE_LABEL = { idle: 'Standing by', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking' } as const;

type LogKind = 'info' | 'heard' | 'atlas' | 'turn' | 'warn' | 'error';
interface LogLine {
  id: number;
  at: number;
  kind: LogKind;
  text: string;
}
const LOG_LABEL: Record<LogKind, string> = { info: 'System', heard: 'You', atlas: 'Atlas', turn: 'Timing', warn: 'Notice', error: 'Error' };

const saved = (key: string) => {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
};
const save = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage refused: the setting lasts for this page load only.
  }
};
const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour12: false });
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const money = (n: number) => (n === 0 ? '$0.00' : n < 0.01 ? 'under 1\u00a2' : `$${n.toFixed(2)}`);
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export default function App() {
  const [unlocked, setUnlocked] = useState(DEMO || getPasscode() !== '');
  const [gateError, setGateError] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [log, setLog] = useState<LogLine[]>([]);
  const [partial, setPartial] = useState('');
  const [caption, setCaption] = useState('');
  const [error, setError] = useState('');
  const [provider, setProvider] = useState<VoiceProvider>(saved('atlas.provider') === 'fish' ? 'fish' : 'elevenlabs');
  const [voiceId, setVoiceId] = useState(saved('atlas.voice'));
  const [fishVoice, setFishVoice] = useState(saved('atlas.fishVoice'));
  const [voices, setVoices] = useState<Array<{ id: string; name: string }>>([]);
  const [speechChars, setSpeechChars] = useState(0);
  const [liveSecs, setLiveSecs] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [view, setView] = useState<View>('atlas');
  // Which way the open view slides in: from the right when he moves along the tabs, from the left when he moves back.
  const [slide, setSlide] = useState<'' | 'fwd' | 'back'>('');
  const openView = useCallback((next: View) => {
    setView((current) => {
      if (next !== current) setSlide(VIEWS.findIndex((tab) => tab.id === next) > VIEWS.findIndex((tab) => tab.id === current) ? 'fwd' : 'back');
      return next;
    });
  }, []);
  const [chatOpen, setChatOpen] = useState(false);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [chatWaiting, setChatWaiting] = useState(false);
  const chatId = useRef(0);
  // Graphics he asked to keep come back with the page; the demo starts empty.
  const [cards, setCards] = useState<Card[]>(() => (DEMO ? [] : loadKept()));
  const [connections, setConnections] = useState<Connection[]>(loadConnections);
  const [status, setStatus] = useState<Status | null>(null);
  const [spotify, setSpotify] = useState<boolean | null>(null);
  const [musicTick, setMusicTick] = useState(0);
  const [memoryTick, setMemoryTick] = useState(0);
  // The days he trained, by kind, from his synced records; trackers fill themselves from these.
  const [days, setDays] = useState<Record<string, string[]>>({});
  const daysRef = useRef(days);
  daysRef.current = days;

  const [player] = useState(createPlayer);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const settings = useRef({ provider, voiceId, fishVoice });
  settings.current = { provider, voiceId, fishVoice };
  const ears = useRef<Ears | null>(null);
  const micNode = useRef<AnalyserNode | null>(null);
  const logId = useRef(0);
  const cardId = useRef(cards.length);
  const cardsRef = useRef(cards);
  cardsRef.current = cards;
  const connectionsRef = useRef(connections);
  connectionsRef.current = connections;
  // When this visit began: memory brings back the talks from before it.
  const since = useRef(new Date().toISOString());
  // Whether his store is there to save into; nothing is sent to it until the server says so.
  const canStore = useRef(false);
  canStore.current = Boolean(status?.library);
  // Music requests go out one after another, so a song and the ones queued behind it land in order.
  const musicLine = useRef<Promise<unknown>>(Promise.resolve());
  const logBox = useRef<HTMLOListElement>(null);

  const addLog = useCallback((kind: LogKind, text: string) => {
    logId.current += 1;
    const line = { id: logId.current, at: Date.now(), kind, text };
    setLog((lines) => [...lines.slice(-199), line]);
  }, []);

  const fail = useCallback(
    (message: string) => {
      setError(message);
      addLog('error', message);
      if (message === 'Wrong passcode') {
        setUnlocked(false);
        setGateError('That passcode was refused.');
      }
    },
    [addLog],
  );

  const convo = useMemo(
    () =>
      createConversation({
        streamReply: DEMO ? demoReply : (messages, onDelta, signal) => streamReply(messages, onDelta, signal, connectionsRef.current, describeKept(cardsRef.current, new Date(), daysRef.current), since.current),
        fetchAudio: DEMO
          ? demoAudio
          : async (text, signal) => {
              const s = settings.current;
              const voice = s.provider === 'fish' ? s.fishVoice : s.voiceId;
              const response = await apiFetch('/api/speak', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ text, provider: s.provider, voiceId: voice.trim() || undefined }),
                signal,
              });
              return response.blob();
            },
        play: DEMO ? demoPlay : (blob, signal) => player.play(blob, signal),
        now: () => performance.now(),
        heardDelayMs: SILENCE_SECS * 1000,
        // A reply that finishes after Stop must not flip the globe back on.
        onState: (state) => setPhase((current) => (current === 'idle' ? current : state)),
        onTurn(turn) {
          setTurns((all) => [...all, turn]);
          // Every talk is kept in his own store. A tap on a card is not a talk, and neither is a sentence he was cut off in.
          if (!DEMO && canStore.current && !turn.user.startsWith('(screen)') && (turn.reply || !turn.interrupted)) {
            apiFetch('/api/memory', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ talk: { said: turn.user, reply: turn.reply } }) })
              .then(() => setMemoryTick((tick) => tick + 1))
              .catch((error) => addLog('warn', `This talk was not saved: ${messageOf(error)}`));
          }
          if (turn.silent) {
            // A typed turn: the answer goes into the chat as text and nothing is spoken.
            chatId.current += 1;
            const line: ChatLine = { id: chatId.current, who: 'atlas', text: answerLine(turn) };
            setChat((all) => [...all.slice(-39), line]);
            setChatWaiting(false);
            if (turn.reply) addLog('atlas', turn.reply);
            return;
          }
          const tail = turn.interrupted ? ', interrupted' : '';
          addLog('turn', turn.firstAudioMs === null ? `No answer spoken${tail}` : `Answered in ${turn.firstAudioMs} ms${tail}`);
          if (turn.reply) addLog('atlas', turn.reply);
        },
        onError: fail,
        onSentence(sentence) {
          setCaption(sentence);
          setSpeechChars((chars) => chars + sentence.length);
        },
        onVisual(json) {
          const visual = parseVisual(json);
          if (!visual) return;
          cardId.current += 1;
          const id = cardId.current;
          setCards((current) => placeCard(current, visual, id));
          // On a phone the board sits below the globe, so bring what just arrived into view.
          if (visual.type !== 'clear' && visual.type !== 'keep') reveal.current = visual.title.toLowerCase();
        },
        onLog(json) {
          let text = '';
          try {
            text = String((JSON.parse(json) as { text?: unknown }).text ?? '').trim();
          } catch {
            text = '';
          }
          if (!text) return;
          if (DEMO) return addLog('info', `Would queue for your sheet: ${text}`);
          apiFetch('/api/log', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) })
            .then(() => addLog('info', `Queued for your sheet: ${text}`))
            .catch((error) => fail(`Could not queue the log: ${messageOf(error)}`));
        },
        onMusic(json) {
          let request: { action?: unknown; query?: unknown; kind?: unknown } = {};
          try {
            request = JSON.parse(json) as typeof request;
          } catch {
            return;
          }
          if (DEMO || typeof request.action !== 'string') return;
          const body = JSON.stringify({
            action: request.action,
            query: typeof request.query === 'string' ? request.query : undefined,
            kind: typeof request.kind === 'string' ? request.kind : undefined,
          });
          musicLine.current = musicLine.current
            .then(() => apiFetch('/api/spotify', { method: 'POST', headers: { 'content-type': 'application/json' }, body }))
            .then(() => setMusicTick((tick) => tick + 1))
            .catch((error) => fail(messageOf(error)));
        },
        onMemory(tag, json) {
          let request: { kind?: unknown; text?: unknown; id?: unknown } = {};
          try {
            request = JSON.parse(json) as typeof request;
          } catch {
            return;
          }
          if (DEMO) return addLog('info', tag === 'remember' ? `Would remember: ${String(request.text ?? '')}` : 'Would forget a note');
          const sent =
            tag === 'remember'
              ? apiFetch('/api/memory', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: request.kind, text: request.text }) })
              : apiFetch(`/api/memory?id=${encodeURIComponent(String(request.id ?? ''))}`, { method: 'DELETE' });
          sent
            .then(() => {
              addLog('info', tag === 'remember' ? `Remembered: ${String(request.text ?? '')}` : 'Forgot a note.');
              setMemoryTick((tick) => tick + 1);
            })
            .catch((error) => fail(`Memory was not changed: ${messageOf(error)}`));
        },
      }),
    [addLog, fail, player],
  );

  // Bumped on every start and stop, so a start that is still connecting can tell it was cancelled.
  const run = useRef(0);

  const stop = useCallback(() => {
    run.current += 1;
    convo.stop();
    ears.current?.close();
    ears.current = null;
    micNode.current = null;
    demoLevels.mic = 0;
    demoLevels.voice = 0;
    setPhase('idle');
    setPartial('');
  }, [convo]);

  const start = useCallback(async () => {
    setError('');
    setCaption('');
    if (!DEMO) player.unlock(); // has to happen inside the tap
    run.current += 1;
    const thisRun = run.current;
    setPhase('listening');
    const handlers: EarsHandlers = {
      onPartial(text) {
        setPartial(text);
        convo.handlePartial(text);
      },
      onCommitted(text) {
        setPartial('');
        if (!text.trim()) return;
        addLog('heard', text.trim());
        void convo.handleCommitted(text, { spoken: true });
      },
      onError: fail,
      onNote: (text) => addLog('info', text),
      onClosed() {
        addLog('warn', 'Ears disconnected. Tap the globe to reconnect.');
        stop();
      },
    };
    try {
      // The live-transcription SDK is the heavy part of the page; load it only when a real call starts.
      const opened = DEMO
        ? demoEars(handlers, () => phaseRef.current !== 'listening')
        : await (await import('./loop/ears')).startEars(handlers);
      if (run.current !== thisRun) return opened.close();
      ears.current = opened;
      addLog('info', DEMO ? 'Demo conversation started: simulated, no sound.' : 'Listening.');
      if (DEMO) return;
      // The microphone track appears once the browser grants it; tap it for the input waveform.
      let tries = 0;
      const poll = window.setInterval(() => {
        tries += 1;
        const track = ears.current?.track();
        if (track) micNode.current = player.tapMic(track);
        if (track || tries > 30 || !ears.current) window.clearInterval(poll);
      }, 300);
    } catch (error) {
      if (run.current !== thisRun) return;
      stop();
      fail(messageOf(error));
    }
  }, [addLog, convo, fail, player, stop]);

  // A tap on a card reaches Atlas as a turn of its own, so it can answer out loud. Only while a call is live.
  const act = useCallback(
    (text: string) => {
      if (phaseRef.current === 'idle') return;
      addLog('info', text);
      void convo.handleCommitted(text);
    },
    [addLog, convo],
  );

  const keepCard = useCallback((card: Card, keep: boolean) => {
    setCards((all) => placeCard(all, { type: 'keep', title: card.visual.title, on: keep }, card.id));
  }, []);
  const changeCard = useCallback((card: Card, visual: Card['visual']) => {
    setCards((all) => all.map((one) => (one.id === card.id ? { ...one, visual } : one)));
  }, []);
  const keepFull = cards.filter((card) => card.kept).length >= MAX_KEPT;

  const sendTyped = useCallback(
    (text: string) => {
      const said = text.trim();
      if (!said) return;
      chatId.current += 1;
      const line: ChatLine = { id: chatId.current, who: 'you', text: said };
      setChat((all) => [...all.slice(-39), line]);
      setChatWaiting(true);
      addLog('heard', `Typed: ${said}`);
      void convo.handleCommitted(said, { silent: true });
    },
    [addLog, convo],
  );

  const toggle = useCallback(() => {
    if (phaseRef.current === 'idle') void start();
    else stop();
  }, [start, stop]);

  const signals = useMemo<Signals>(() => {
    const buffer = new Uint8Array(512);
    const level = (node: AnalyserNode | null) => {
      if (!node) return 0;
      node.getByteTimeDomainData(buffer);
      let sum = 0;
      for (let i = 0; i < buffer.length; i += 1) {
        const d = (buffer[i] - 128) / 128;
        sum += d * d;
      }
      return Math.min(1, Math.sqrt(sum / buffer.length) * 3.5);
    };
    return {
      mic: () => (DEMO ? demoLevels.mic : level(micNode.current)),
      voice: () => (DEMO ? demoLevels.voice : level(player.voice())),
    };
  }, [player]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(Date.now());
      if (phaseRef.current !== 'idle') setLiveSecs((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!unlocked || DEMO) return;
    let cancelled = false;
    apiFetch('/api/voices')
      .then((response) => response.json())
      .then((list) => {
        if (!cancelled && Array.isArray(list)) setVoices(list);
      })
      .catch((error) => {
        if (cancelled) return;
        const message = messageOf(error);
        if (message === 'Wrong passcode') fail(message);
        else addLog('warn', `Voice list unavailable: ${message}`);
      });
    return () => {
      cancelled = true;
    };
  }, [unlocked, addLog, fail]);

  useEffect(() => {
    if (!unlocked || DEMO) return;
    let cancelled = false;
    apiFetch('/api/status')
      .then((response) => response.json())
      .then((answer: Status) => {
        if (!cancelled) setStatus(answer);
      })
      .catch(() => {
        // The voice list request reports a locked or unreachable server; this one stays quiet.
      });
    return () => {
      cancelled = true;
    };
  }, [unlocked]);

  useEffect(() => {
    if (!unlocked || DEMO) return;
    let cancelled = false;
    apiFetch('/api/spotify')
      .then((response) => response.json())
      .then((answer: { connected?: boolean }) => {
        if (!cancelled) setSpotify(Boolean(answer.connected));
      })
      .catch(() => {
        // Unknown stays unknown; the Connections view shows it as not connected yet.
      });
    return () => {
      cancelled = true;
    };
  }, [unlocked]);

  // Coming back from the Spotify sign-in: say how it went, then tidy the address.
  useEffect(() => {
    const outcome = new URLSearchParams(window.location.search).get('spotify');
    if (!outcome) return;
    setView('connections');
    if (outcome === 'connected') addLog('info', 'Spotify connected.');
    else if (outcome === 'declined') setError('Spotify sign-in was cancelled.');
    else {
      const why = new URLSearchParams(window.location.search).get('why') ?? '';
      const reason = why.startsWith('store:')
        ? `Spotify signed you in, but Atlas could not save it (the store answered ${why.slice(6)}). Check that SUPABASE_SECRET_KEY is the secret key from the Outranked project.`
        : why === 'spotify:invalid_client'
          ? 'Spotify did not accept the app keys. Check SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in Vercel.'
          : why === 'spotify:invalid_grant'
            ? 'Spotify rejected the sign-in code. The redirect address on the Spotify app has to match exactly.'
            : `Spotify sign-in did not finish (${why || 'no reason given'}).`;
      setError(reason);
    }
    window.history.replaceState(null, '', window.location.pathname);
  }, [addLog]);

  const connectSpotify = useCallback(() => {
    apiFetch('/api/spotify/start', { method: 'POST' })
      .then((response) => response.json())
      .then((answer: { url?: string }) => {
        // Only ever leave for Spotify's own sign-in page.
        if (answer.url?.startsWith('https://accounts.spotify.com/')) window.location.href = answer.url;
      })
      .catch((error) => fail(messageOf(error)));
  }, [fail]);

  useEffect(() => saveConnections(connections), [connections]);
  // The title of a graphic that has just arrived and still has to be scrolled into view on a narrow screen.
  const reveal = useRef('');
  useEffect(() => {
    const title = reveal.current;
    if (!title) return;
    reveal.current = '';
    if (!window.matchMedia('(max-width: 1099px)').matches) return;
    const card = cards.find((one) => one.visual.title.toLowerCase() === title);
    if (card) document.getElementById(`card-${card.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [cards]);

  // Kept graphics live in his store as well as on this device, so they follow him from laptop to phone.
  // `boardSent` is the list as his store last had it; `boardDirty` means he has changed it here since.
  const boardSent = useRef<string | null>(null);
  const boardDirty = useRef(false);

  const pullBoard = useCallback(() => {
    if (DEMO) return;
    apiFetch('/api/memory?board=1')
      .then((response) => response.json())
      .then((answer: { cards?: unknown }) => {
        // He changed something while the answer was on its way: his change stands and is sent instead.
        if (boardDirty.current) return;
        if (!Array.isArray(answer.cards)) {
          // Nothing saved yet: start his store off with what this device has, if it has anything kept.
          boardSent.current = '[]';
          setCards((all) => [...all]);
          return;
        }
        const merged = takeServerKept(cardsRef.current, answer.cards, cardId.current);
        cardId.current += merged.filter((card) => card.kept).length;
        boardSent.current = JSON.stringify(packKept(merged));
        setCards(merged);
      })
      .catch(() => {
        // No store, or it cannot be reached: kept graphics stay on this device only.
      });
  }, []);

  const pullDays = useCallback(() => {
    if (DEMO) return;
    apiFetch('/api/memory?days=1')
      .then((response) => response.json())
      .then((answer: { days?: unknown }) => {
        const found: Record<string, string[]> = {};
        const given = answer.days !== null && typeof answer.days === 'object' ? (answer.days as Record<string, unknown>) : {};
        for (const [kind, list] of Object.entries(given)) {
          if (Array.isArray(list)) found[kind] = list.filter((day): day is string => typeof day === 'string');
        }
        setDays(found);
      })
      .catch(() => {
        // No store or no list yet: trackers show only the days he marks himself.
      });
  }, []);

  useEffect(() => {
    if (!unlocked || DEMO) return;
    pullBoard();
    pullDays();
    const onShow = () => {
      if (document.hidden) return;
      pullBoard();
      pullDays();
    };
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, [unlocked, pullBoard, pullDays]);

  useEffect(() => {
    if (DEMO) return;
    saveKept(cards);
    const packed = JSON.stringify(packKept(cards));
    if (boardSent.current === null || packed === boardSent.current) return;
    boardDirty.current = true;
    const id = window.setTimeout(() => {
      apiFetch('/api/memory?board=1', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: `{"cards":${packed}}` })
        .then(() => {
          boardSent.current = packed;
        })
        .catch(() => {
          // Not saved this time; the next change tries again and this device still has it.
        })
        .finally(() => {
          boardDirty.current = false;
        });
    }, 700);
    return () => window.clearTimeout(id);
  }, [cards]);
  useEffect(() => save('atlas.provider', provider), [provider]);
  useEffect(() => save('atlas.voice', voiceId), [voiceId]);
  useEffect(() => save('atlas.fishVoice', fishVoice), [fishVoice]);

  useEffect(() => {
    const box = logBox.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [log, view]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName ?? '';
      if (event.code !== 'Space' || /INPUT|SELECT|TEXTAREA|BUTTON|A/.test(tag)) return;
      event.preventDefault();
      toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);

  useEffect(() => stop, [stop]);

  const cost = estimateCost({ speechChars, provider, sessionSeconds: liveSecs, turns: turns.length });
  const overBudget = cost.monthAt30Min !== null && cost.monthAt30Min > BUDGET_USD;

  return (
    <div className={`hud phase-${phase}`}>
      <header className="top">
        <div className="brand">
          <svg viewBox="0 0 40 40" aria-hidden="true">
            <path d="M20 3 35 11.5v17L20 37 5 28.5v-17Z M20 3v12 M5 11.5 20 20l15-8.5 M20 20v17 M12.5 15.7v9.6L20 29.5l7.5-4.2v-9.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
          </svg>
          <div>
            <h1>Atlas</h1>
            <p className="status">
              <b>{PHASE_LABEL[phase]}</b>
              {DEMO && <em>Demo, simulated</em>}
            </p>
          </div>
        </div>
        <div className="top-right">
          <Tabs tabs={VIEWS} value={view} onChange={openView} />
          <p className="clock">
            {cards.some((card) => !card.kept) && (
              <button type="button" onClick={() => setCards((all) => all.filter((card) => card.kept))}>
                Clear screen
              </button>
            )}
            <span>{new Date(now).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</span>
            <span>{new Date(now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
          </p>
        </div>
      </header>

      {error && (
        <div className="alert" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')}>
            Dismiss
          </button>
        </div>
      )}

      <main className="grid">
        <Board
          cards={cards.filter((card) => card.side === 'left')}
          onAct={act}
          onKeep={keepCard}
          onChange={changeCard}
          keepFull={keepFull}
          days={days}
          lead={<Music active={unlocked && !DEMO && spotify === true} refreshKey={musicTick} onError={fail} />}
        />

        <Core phase={phase} signals={signals} onToggle={toggle} partial={partial} caption={caption} />

        {view === 'atlas' ? (
          <Board
            key="atlas"
            className={slide && `view-in ${slide}`}
            cards={cards.filter((card) => card.side === 'right')}
            hint="Graphics land here as you talk."
            onAct={act}
            onKeep={keepCard}
            onChange={changeCard}
            keepFull={keepFull}
            days={days}
          />
        ) : (
          <div className={`col side ${slide && `view-in ${slide}`}`} key={view}>
            {view === 'memory' && <Memory demo={DEMO} available={Boolean(status?.library)} refreshKey={memoryTick} onError={fail} />}
            {view === 'connections' && (
              <Connections
                demo={DEMO}
                status={status}
                list={connections}
                spotifyConnected={spotify}
                onConnectSpotify={connectSpotify}
                onAdd={(input) => {
                  const added = addConnection(connections, input);
                  if ('error' in added) return added.error;
                  setConnections(added.list);
                  return null;
                }}
                onRemove={(name) => setConnections((list) => removeConnection(list, name))}
              />
            )}
            {view === 'cost' && (
              <>
                <Panel title="Cost" className="fit">
                  <table className="cost">
                    <tbody>
                      <tr>
                        <th scope="row">Voice</th>
                        <td>{speechChars} characters</td>
                        <td>{money(cost.voice)}</td>
                      </tr>
                      <tr>
                        <th scope="row">Ears</th>
                        <td>{mmss(liveSecs)} listening</td>
                        <td>{money(cost.ears)}</td>
                      </tr>
                      <tr>
                        <th scope="row">Brain</th>
                        <td>{turns.length} exchanges</td>
                        <td>{money(cost.brain)}</td>
                      </tr>
                      <tr className="sum">
                        <th scope="row">Session</th>
                        <td />
                        <td>{money(cost.total)}</td>
                      </tr>
                    </tbody>
                  </table>
                  <p className="kv gap between">
                    <span>A month at 30 minutes a day</span>
                    {cost.monthAt30Min === null ? (
                      <span>After 30 seconds of talk</span>
                    ) : (
                      <span>
                        <b className={overBudget ? 'warn' : ''}>${cost.monthAt30Min.toFixed(0)}</b> of ${BUDGET_USD}
                      </span>
                    )}
                  </p>
                  <Meter pct={cost.monthAt30Min === null ? null : (cost.monthAt30Min / BUDGET_USD) * 100} tone={overBudget ? 'warn' : 'ok'} />
                  <p className="hint">Estimate from published rates, not a bill.</p>
                </Panel>
              </>
            )}
            {view === 'system' && (
              <>
                <Panel title="Voice" className="fit">
                  <div className="seg" role="group" aria-label="Voice provider">
                    <button type="button" className={provider === 'elevenlabs' ? 'on' : ''} aria-pressed={provider === 'elevenlabs'} onClick={() => setProvider('elevenlabs')}>
                      ElevenLabs
                    </button>
                    <button type="button" className={provider === 'fish' ? 'on' : ''} aria-pressed={provider === 'fish'} onClick={() => setProvider('fish')}>
                      Fish Audio
                    </button>
                  </div>
                  {provider === 'elevenlabs' ? (
                    <div className="pair">
                      <label className="field">
                        Voice
                        <select value={voices.some((v) => v.id === voiceId) ? voiceId : ''} onChange={(e) => setVoiceId(e.target.value)}>
                          <option value="">{voiceId && !voices.some((v) => v.id === voiceId) ? 'Pasted ID' : 'Mark Boulder (default)'}</option>
                          {voices.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        Or paste a voice ID
                        <input value={voiceId} onChange={(e) => setVoiceId(e.target.value)} placeholder="ElevenLabs voice ID" spellCheck={false} />
                      </label>
                    </div>
                  ) : (
                    <label className="field">
                      Fish voice ID (blank uses Fish's default)
                      <input value={fishVoice} onChange={(e) => setFishVoice(e.target.value)} placeholder="Fish Audio voice ID" spellCheck={false} />
                    </label>
                  )}
                  <dl className="facts">
                    <div>
                      <dt>Session</dt>
                      <dd>{mmss(liveSecs)}</dd>
                    </div>
                    <div>
                      <dt>Exchanges</dt>
                      <dd>{turns.length}</dd>
                    </div>
                    <div>
                      <dt>Characters</dt>
                      <dd>{speechChars}</dd>
                    </div>
                  </dl>
                  <p className="hint">A voice change applies from Atlas's next sentence.</p>
                </Panel>
                <Panel title="Log" className="grow">
                  <ol className="log" ref={logBox} aria-label="Event log">
                    {log.length === 0 && <li className="info">Awaiting first contact.</li>}
                    {log.map((line) => (
                      <li key={line.id} className={line.kind}>
                        <time>{clock(line.at)}</time> <b>{LOG_LABEL[line.kind]}</b> {line.text}
                      </li>
                    ))}
                  </ol>
                </Panel>
                <p className="tools">
                  {!DEMO && (
                    <button
                      type="button"
                      onClick={() => {
                        stop();
                        setPasscode('');
                        setUnlocked(false);
                      }}
                    >
                      Lock
                    </button>
                  )}
                  {!PINNED_DEMO && <a href={DEMO ? window.location.pathname : '?demo'}>{DEMO ? 'Exit demo' : 'Demo'}</a>}
                </p>
              </>
            )}
          </div>
        )}
      </main>

      {unlocked && <Chat open={chatOpen} lines={chat} waiting={chatWaiting} onToggle={() => setChatOpen((open) => !open)} onSend={sendTyped} />}

      {!unlocked && (
        <Gate
          error={gateError}
          onUnlock={(value) => {
            setPasscode(value);
            setGateError('');
            setError('');
            setUnlocked(true);
          }}
        />
      )}
    </div>
  );
}

function Gate({ error, onUnlock }: { error: string; onUnlock(value: string): void }) {
  const [value, setValue] = useState('');
  return (
    <div className="gate">
      <form
        className="panel gate-box"
        onSubmit={(event) => {
          event.preventDefault();
          if (value) onUnlock(value);
        }}
      >
        <header className="panel-head">
          <h2>Locked</h2>
        </header>
        <div className="panel-body">
          <p className="hint">Atlas answers only to its owner.</p>
          <label className="field">
            Passcode
            <input type="password" value={value} onChange={(e) => setValue(e.target.value)} autoFocus autoComplete="current-password" />
          </label>
          {error && (
            <p className="gate-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="on">
            Unlock
          </button>
          <p className="hint">
            No keys set yet? <a href="?demo">Watch the demo</a>.
          </p>
        </div>
      </form>
    </div>
  );
}
