import type { Msg } from './brain';
import type { Ears, EarsHandlers } from './ears';
import { SILENCE_SECS } from './timing';

/**
 * Demo mode (?demo in the address): a scripted conversation with no network,
 * no microphone and no sound, so the dashboard can be seen moving before any
 * keys are set. Everything here is simulated and the page says so.
 */
const SCRIPT: Array<[string, string]> = [
  ['Atlas, what should I hit first tonight?', 'The reading. It is due first and it is the shortest. Want the rest ordered after it?'],
  ['Yeah, order the rest.', 'Problem set second, then the essay outline. Stop at nine forty-five so you are not wrecked tomorrow.'],
  ['How long for the problem set?', 'About fifty minutes if you skip the optional ones. Go deeper on any of them?'],
];

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const id = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(id);
      resolve();
    });
  });

/** Synthetic levels (0 to 1) so the waveforms and the globe have something to draw. */
export const demoLevels = { mic: 0, voice: 0 };

export function demoEars(handlers: EarsHandlers, isBusy: () => boolean): Ears {
  const stop = new AbortController();
  void (async () => {
    for (let i = 0; !stop.signal.aborted; i += 1) {
      const said = SCRIPT[i % SCRIPT.length][0];
      await wait(1400, stop.signal);
      const words = said.split(' ');
      for (let w = 1; w <= words.length && !stop.signal.aborted; w += 1) {
        demoLevels.mic = 0.35 + Math.random() * 0.5;
        handlers.onPartial(words.slice(0, w).join(' '));
        await wait(170, stop.signal);
      }
      demoLevels.mic = 0;
      await wait(SILENCE_SECS * 1000, stop.signal);
      if (stop.signal.aborted) break;
      handlers.onCommitted(said);
      await wait(400, stop.signal);
      while (isBusy() && !stop.signal.aborted) await wait(200, stop.signal);
    }
  })();
  return { close: () => stop.abort(), track: () => null };
}

export async function demoReply(messages: Msg[], onDelta: (t: string) => void, signal: AbortSignal): Promise<string> {
  const asked = messages[messages.length - 1]?.content ?? '';
  const reply = (SCRIPT.find(([q]) => q === asked) ?? SCRIPT[0])[1];
  await wait(90 + Math.random() * 100, signal);
  let full = '';
  for (const word of reply.split(' ')) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    full += `${word} `;
    onDelta(`${word} `);
    await wait(10, signal);
  }
  return full;
}

export async function demoAudio(text: string, signal: AbortSignal): Promise<Blob> {
  await wait(60 + Math.random() * 200, signal);
  return new Blob([text]);
}

/** "Plays" a clip by waiting as long as the words would take to say, moving the voice level meanwhile. */
export async function demoPlay(blob: Blob, signal: AbortSignal): Promise<void> {
  const text = await blob.text();
  const until = performance.now() + text.length * 58;
  while (performance.now() < until && !signal.aborted) {
    demoLevels.voice = 0.3 + Math.random() * 0.6;
    await wait(70, signal);
  }
  demoLevels.voice = 0;
}
