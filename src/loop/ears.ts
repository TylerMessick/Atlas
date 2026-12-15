import { CommitStrategy, RealtimeEvents, Scribe } from '@elevenlabs/client';
import { apiFetch } from '../api';
import { SILENCE_SECS } from './timing';

export interface EarsHandlers {
  onPartial(text: string): void;
  onCommitted(text: string): void;
  onError(message: string): void;
  /** The socket closed without us asking: session limit, network drop, bad token. */
  onClosed(): void;
}

export interface Ears {
  close(): void;
  /** The live microphone track once the browser has granted it; used only to draw the input waveform. */
  track(): MediaStreamTrack | null;
}

const EARS_MODEL = 'scribe_v3_live';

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

/** Opens the microphone and streams live transcription from ElevenLabs. */
export async function startEars(handlers: EarsHandlers): Promise<Ears> {
  const response = await apiFetch('/api/ears-token', { method: 'POST' });
  const { token } = (await response.json()) as { token: string };

  const connection = Scribe.connect({
    token,
    modelId: EARS_MODEL,
    commitStrategy: CommitStrategy.VAD,
    vadSilenceThresholdSecs: SILENCE_SECS,
    // English only: left to guess, the transcriber sometimes hears another language.
    languageCode: 'en',
    microphone: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });

  let closedByUs = false;
  const events = RealtimeEvents as unknown as Record<string, string>;
  const on = connection.on.bind(connection) as (event: string, listener: (data: any) => void) => void;

  on(events.PARTIAL_TRANSCRIPT, (data) => handlers.onPartial(String(data?.text ?? '')));
  on(events.COMMITTED_TRANSCRIPT, (data) => handlers.onCommitted(String(data?.text ?? '')));
  for (const name of FAILURES) {
    if (events[name]) on(events[name], (data) => handlers.onError(`Ears: ${data?.error ?? name}`));
  }
  on(events.ERROR, (data) => {
    if (data instanceof Error) handlers.onError(`Ears: ${data.message}`);
  });
  on(events.CLOSE, () => {
    if (!closedByUs) handlers.onClosed();
  });

  return {
    close() {
      closedByUs = true;
      connection.close();
    },
    // The SDK keeps the track on a private field; if a future version moves it the waveform just stays flat.
    track: () => (connection as unknown as { _mediaStreamTrack?: MediaStreamTrack })._mediaStreamTrack ?? null,
  };
}
