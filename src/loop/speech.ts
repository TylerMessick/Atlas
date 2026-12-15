export interface SpeechQueue {
  enqueue(text: string): void;
  stop(): void;
  readonly speaking: boolean;
}

export interface SpeechDeps {
  fetchAudio(text: string, signal: AbortSignal): Promise<Blob>;
  play(blob: Blob, signal: AbortSignal): Promise<void>;
  onFirstAudio?(): void;
  onIdle?(): void;
  onError?(error: unknown): void;
}

/**
 * Speaks queued sentences in order. Audio for every queued sentence is
 * requested immediately so the next clip is ready when the current one ends.
 * stop() cuts everything off at once; that is how an interruption lands.
 */
export function createSpeechQueue(deps: SpeechDeps): SpeechQueue {
  // Bumped on stop() so work started before the stop can tell it is stale.
  let generation = 0;
  let controller = new AbortController();
  let pending: Array<Promise<Blob | null>> = [];
  let running = false;
  let announced = false;

  async function drain(gen: number, signal: AbortSignal) {
    while (gen === generation && pending.length > 0) {
      const blob = await pending.shift()!;
      if (gen !== generation) return;
      if (!blob) continue;
      if (!announced) {
        announced = true;
        deps.onFirstAudio?.();
      }
      try {
        await deps.play(blob, signal);
      } catch (error) {
        if (gen === generation) deps.onError?.(error);
      }
    }
    if (gen !== generation) return;
    running = false;
    announced = false;
    deps.onIdle?.();
  }

  return {
    enqueue(text) {
      const gen = generation;
      const signal = controller.signal;
      pending.push(
        deps.fetchAudio(text, signal).catch((error) => {
          if (gen === generation) deps.onError?.(error);
          return null;
        }),
      );
      if (!running) {
        running = true;
        void drain(gen, signal);
      }
    },
    stop() {
      generation += 1;
      controller.abort();
      controller = new AbortController();
      pending = [];
      running = false;
      announced = false;
    },
    get speaking() {
      return running;
    },
  };
}
