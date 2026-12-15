import { CommitStrategy, RealtimeEvents, Scribe } from '@elevenlabs/client';
import { apiFetch } from '../api';
import { PAUSE_SECS, SILENCE_SECS } from './timing';

export interface EarsHandlers {
  onPartial(text: string): void;
  onCommitted(text: string): void;
  onError(message: string): void;
  /** Something worth a line in the log that is not a failure, such as falling back to plainer settings. */
  onNote?(text: string): void;
  /** The socket closed without us asking: session limit, network drop, bad token. */
  onClosed(): void;
}

export interface Ears {
  close(): void;
  /** The live microphone track once the browser has granted it; used only to draw the input waveform. */
  track(): MediaStreamTrack | null;
}

const EARS_MODEL = 'scribe_v3_live';

/**
 * How Atlas asks to be heard, best first.
 *
 * The first set hands a sentence over when the transcriber judges the thought finished rather than after a
 * fixed pause, so a breath mid-sentence no longer splits it, and it ignores music and other voices in the
 * room. The SDK's own list of strategies does not name 'turn_prediction' yet; the service takes it as given.
 * None of this can be tried without his key, so when the service refuses a set the next, plainer one is used
 * for the rest of this page load. The last set is the one that was already working.
 */
const HEARING: Array<Record<string, unknown>> = [
  { commitStrategy: 'turn_prediction', vadSilenceThresholdSecs: PAUSE_SECS, filterBackgroundAudio: true },
  { commitStrategy: CommitStrategy.VAD, vadSilenceThresholdSecs: SILENCE_SECS, filterBackgroundAudio: true },
  { commitStrategy: CommitStrategy.VAD, vadSilenceThresholdSecs: SILENCE_SECS },
];
/** Which of those sets to start with; moves down the list each time the service refuses one. */
let level = 0;

const FAILURES = [
  'AUTH_ERROR',
  'QUOTA_EXCEEDED',
  'TRANSCRIBER_ERROR',
  'UNACCEPTED_TERMS',
  'RATE_LIMITED',
  'INPUT_ERROR',
  'QUEUE_OVERFLOW',
  'RESOURCE_EXHAUSTED',
  'SESSION_TIME_LIMIT_EXCEEDED',
] as const;

type Connection = ReturnType<typeof Scribe.connect>;

/** Opens the microphone and streams live transcription from ElevenLabs. */
export async function startEars(handlers: EarsHandlers): Promise<Ears> {
  let closedByUs = false;
  let live: Connection | null = null;
  const events = RealtimeEvents as unknown as Record<string, string>;

  async function open(): Promise<Connection> {
    const response = await apiFetch('/api/ears-token', { method: 'POST' });
    const { token } = (await response.json()) as { token: string };
    const mine = level;

    const connection = Scribe.connect({
      token,
      modelId: EARS_MODEL,
      // English only: left to guess, the transcriber sometimes hears another language.
      languageCode: 'en',
      microphone: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      ...HEARING[mine],
    } as Parameters<typeof Scribe.connect>[0]);

    // Set once this connection has been given up on, so its own closing is not reported as a drop.
    let replaced = false;
    const on = connection.on.bind(connection) as (event: string, listener: (data: any) => void) => void;

    on(events.PARTIAL_TRANSCRIPT, (data) => handlers.onPartial(String(data?.text ?? '')));
    on(events.COMMITTED_TRANSCRIPT, (data) => handlers.onCommitted(String(data?.text ?? '')));
    for (const name of FAILURES) {
      if (events[name]) on(events[name], (data) => handlers.onError(`Ears: ${data?.error ?? name}`));
    }
    on(events.INVALID_REQUEST, (data) => {
      const why = String(data?.error ?? 'settings refused');
      if (replaced || closedByUs) return;
      if (mine >= HEARING.length - 1) return handlers.onError(`Ears: ${why}`);
      // The service refused this set of settings. Step down to the next and connect again.
      replaced = true;
      if (level === mine) level = mine + 1;
      handlers.onNote?.(`Hearing fell back to plainer settings (${why}).`);
      connection.close();
      open()
        .then((next) => {
          if (closedByUs) next.close();
          else live = next;
        })
        .catch((error) => {
          if (closedByUs) return;
          handlers.onError(`Ears: ${error instanceof Error ? error.message : String(error)}`);
          handlers.onClosed();
        });
    });
    on(events.ERROR, (data) => {
      if (data instanceof Error) handlers.onError(`Ears: ${data.message}`);
    });
    on(events.CLOSE, () => {
      if (!closedByUs && !replaced) handlers.onClosed();
    });

    return connection;
  }

  live = await open();

  return {
    close() {
      closedByUs = true;
      live?.close();
    },
    // The SDK keeps the track on a private field; if a future version moves it the waveform just stays flat.
    track: () => (live as unknown as { _mediaStreamTrack?: MediaStreamTrack } | null)?._mediaStreamTrack ?? null,
  };
}
