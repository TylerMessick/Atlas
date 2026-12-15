import { expect, test } from 'vitest';
import { createSpeechQueue } from './speech';

type Deferred<T> = { promise: Promise<T>; resolve(v: T): void; reject(e: unknown): void };
function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

/** Fake voice: each text gets a fetch we resolve by hand and a clip we end by hand. */
function harness() {
  const fetches = new Map<string, Deferred<Blob>>();
  const clips = new Map<string, Deferred<void>>();
  const log: string[] = [];
  const signals = new Map<string, AbortSignal>();
  const queue = createSpeechQueue({
    fetchAudio(text, signal) {
      const d = deferred<Blob>();
      fetches.set(text, d);
      signals.set(text, signal);
      return d.promise;
    },
    async play(blob, signal) {
      const text = await blob.text();
      log.push(`play:${text}`);
      const d = deferred<void>();
      clips.set(text, d);
      signal.addEventListener('abort', () => d.resolve());
      await d.promise;
    },
    onFirstAudio: () => log.push('first'),
    onIdle: () => log.push('idle'),
    onError: (e) => log.push(`error:${(e as Error).message}`),
  });
  const arrive = (text: string) => fetches.get(text)!.resolve(new Blob([text]));
  const end = (text: string) => clips.get(text)!.resolve();
  return { queue, log, arrive, end, fetches, signals };
}

test('plays clips in the order they were queued even when a later one arrives first', async () => {
  const h = harness();
  h.queue.enqueue('one');
  h.queue.enqueue('two');
  h.arrive('two');
  await tick();
  expect(h.log).toEqual([]);
  h.arrive('one');
  await tick();
  expect(h.log).toEqual(['first', 'play:one']);
  h.end('one');
  await tick();
  expect(h.log).toEqual(['first', 'play:one', 'play:two']);
});

test('fetches every queued clip straight away so the next one is ready', () => {
  const h = harness();
  h.queue.enqueue('one');
  h.queue.enqueue('two');
  expect([...h.fetches.keys()]).toEqual(['one', 'two']);
});

test('reports idle when the last clip finishes and is no longer speaking', async () => {
  const h = harness();
  h.queue.enqueue('one');
  expect(h.queue.speaking).toBe(true);
  h.arrive('one');
  await tick();
  h.end('one');
  await tick();
  expect(h.log).toEqual(['first', 'play:one', 'idle']);
  expect(h.queue.speaking).toBe(false);
});

test('stop aborts fetches in flight and nothing plays afterwards', async () => {
  const h = harness();
  h.queue.enqueue('one');
  h.queue.enqueue('two');
  h.arrive('one');
  await tick();
  h.queue.stop();
  expect(h.signals.get('two')!.aborted).toBe(true);
  h.arrive('two');
  await tick();
  expect(h.log).toEqual(['first', 'play:one']);
  expect(h.queue.speaking).toBe(false);
});

test('first audio is reported again for a new run after the queue went idle', async () => {
  const h = harness();
  h.queue.enqueue('one');
  h.arrive('one');
  await tick();
  h.end('one');
  await tick();
  h.queue.enqueue('two');
  h.arrive('two');
  await tick();
  expect(h.log).toEqual(['first', 'play:one', 'idle', 'first', 'play:two']);
});

test('a clip that fails to load is reported and the next clip still plays', async () => {
  const h = harness();
  h.queue.enqueue('one');
  h.queue.enqueue('two');
  h.fetches.get('one')!.reject(new Error('voice not allowed'));
  h.arrive('two');
  await tick();
  expect(h.log).toEqual(['error:voice not allowed', 'first', 'play:two']);
});
