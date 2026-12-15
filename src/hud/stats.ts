import type { Turn } from '../loop/conversation';

/** The pass mark from the design: first sound within about a second of him stopping. */
export const TARGET_MS = 1000;

/** Upper edges of the response-time buckets; the last bucket is everything above. */
export const BUCKET_EDGES = [500, 750, 1000, 1500, 2000];

export interface Stats {
  turns: number;
  /** Turns where Atlas actually started speaking. */
  answered: number;
  lastMs: number | null;
  medianMs: number | null;
  firstTokenMedianMs: number | null;
  withinTargetPct: number | null;
  interruptions: number;
  heardWords: number;
  spokenWords: number;
  histogram: number[];
}

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

export function computeStats(turns: Turn[]): Stats {
  const audio = turns.map((t) => t.firstAudioMs).filter((ms): ms is number => ms !== null);
  const tokens = turns.map((t) => t.firstTokenMs).filter((ms): ms is number => ms !== null);
  const histogram = BUCKET_EDGES.map(() => 0).concat(0);
  for (const ms of audio) {
    const bucket = BUCKET_EDGES.findIndex((edge) => ms < edge);
    histogram[bucket === -1 ? BUCKET_EDGES.length : bucket] += 1;
  }
  return {
    turns: turns.length,
    answered: audio.length,
    lastMs: audio.length ? audio[audio.length - 1] : null,
    medianMs: median(audio),
    firstTokenMedianMs: median(tokens),
    withinTargetPct: audio.length
      ? Math.round((audio.filter((ms) => ms <= TARGET_MS).length / audio.length) * 100)
      : null,
    interruptions: turns.filter((t) => t.interrupted).length,
    heardWords: turns.reduce((sum, t) => sum + words(t.user), 0),
    spokenWords: turns.reduce((sum, t) => sum + words(t.reply), 0),
    histogram,
  };
}

export type VoiceProvider = 'elevenlabs' | 'fish';

// Published rates, December 2026. These drive an on-screen estimate, not a bill.
const VOICE_USD_PER_1K_CHARS: Record<VoiceProvider, number> = { elevenlabs: 0.04, fish: 0.015 };
const EARS_USD_PER_HOUR = 0.22;
// Haiku 5.5 at this prompt size is a small fraction of a cent per turn; rounded up.
const BRAIN_USD_PER_TURN = 0.0002;
const MIN_SECONDS_FOR_PROJECTION = 30;

export interface Cost {
  voice: number;
  ears: number;
  brain: number;
  total: number;
  /** What a month of 30 minutes a day would cost at this session's rate; null until there is enough session. */
  monthAt30Min: number | null;
}

export function estimateCost(input: {
  speechChars: number;
  provider: VoiceProvider;
  sessionSeconds: number;
  turns: number;
}): Cost {
  const voice = (input.speechChars / 1000) * VOICE_USD_PER_1K_CHARS[input.provider];
  const ears = (input.sessionSeconds / 3600) * EARS_USD_PER_HOUR;
  const brain = input.turns * BRAIN_USD_PER_TURN;
  const total = voice + ears + brain;
  const monthAt30Min =
    input.sessionSeconds >= MIN_SECONDS_FOR_PROJECTION
      ? (total / (input.sessionSeconds / 60)) * 30 * 30
      : null;
  return { voice, ears, brain, total, monthAt30Min };
}
