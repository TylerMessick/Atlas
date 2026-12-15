// A 44-byte silent WAV. Playing it inside the tap is what lets iOS play later clips without another tap.
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';

export interface Player {
  /** Must be called from inside a tap or click. */
  unlock(): void;
  play(blob: Blob, signal: AbortSignal): Promise<void>;
  /** Analyser on Atlas's voice, for the output waveform and the globe. */
  voice(): AnalyserNode | null;
  /** Analyser on a microphone track, sharing this player's audio context. */
  tapMic(track: MediaStreamTrack): AnalyserNode | null;
}

/** One audio element for the whole session, reused for every clip. */
export function createPlayer(): Player {
  let audio: HTMLAudioElement | null = null;
  let context: AudioContext | null = null;
  let voiceNode: AnalyserNode | null = null;

  return {
    unlock() {
      if (!audio) {
        audio = new Audio();
        audio.preload = 'auto';
        try {
          context = new AudioContext();
          voiceNode = context.createAnalyser();
          voiceNode.fftSize = 512;
          context.createMediaElementSource(audio).connect(voiceNode);
          voiceNode.connect(context.destination);
        } catch {
          // No Web Audio: the voice still plays, only the waveform is lost.
          context = null;
          voiceNode = null;
        }
      }
      void context?.resume();
      audio.src = SILENCE;
      void audio.play().catch(() => {});
    },

    play(blob, signal) {
      return new Promise<void>((resolve, reject) => {
        const element = audio;
        if (!element) return reject(new Error('Tap the globe to start audio'));
        if (signal.aborted) return resolve();
        const url = URL.createObjectURL(blob);
        const cleanup = () => {
          element.removeEventListener('ended', done);
          element.removeEventListener('error', fail);
          signal.removeEventListener('abort', cut);
          URL.revokeObjectURL(url);
        };
        const done = () => {
          cleanup();
          resolve();
        };
        const fail = () => {
          cleanup();
          reject(new Error('The voice clip could not be played'));
        };
        const cut = () => {
          element.pause();
          done();
        };
        element.addEventListener('ended', done);
        element.addEventListener('error', fail);
        signal.addEventListener('abort', cut);
        element.src = url;
        element.play().catch(fail);
      });
    },

    voice: () => voiceNode,

    tapMic(track) {
      if (!context) return null;
      try {
        const node = context.createAnalyser();
        node.fftSize = 512;
        context.createMediaStreamSource(new MediaStream([track])).connect(node);
        return node;
      } catch {
        return null;
      }
    },
  };
}
