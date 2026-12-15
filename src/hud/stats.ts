export type VoiceProvider = 'elevenlabs' | 'fish';

// Published rates, December 2026. These drive an on-screen estimate, not a bill.
const VOICE_USD_PER_1K_CHARS: Record<VoiceProvider, number> = { elevenlabs: 0.04, fish: 0.015 };
const EARS_USD_PER_HOUR = 0.22;
// Haiku 5.5 at this prompt size is a small fraction of a cent per turn; rounded up.
const BRAIN_USD_PER_TURN = 0.0004;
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
