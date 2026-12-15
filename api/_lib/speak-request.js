import { elevenLabsKey } from './keys.js';

export class SpeakInputError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Mark Boulder: American, direct, dry. The sample Tyler heard first.
export const DEFAULT_ELEVENLABS_VOICE = 'fzpMD3Ri4HcPz6BwgeHV';
export const ELEVENLABS_MODEL = 'eleven_v4_turbo';
export const FISH_MODEL = 's2.1-pro';
export const MAX_SPEAK_CHARS = 600;

// The voice id goes into a URL path, so it must be plain letters and digits.
const VOICE_ID = /^[A-Za-z0-9]{8,64}$/;

/** Builds the provider request for one spoken sentence, or throws SpeakInputError. */
export function buildSpeakRequest(input, env = process.env) {
  const text = typeof input?.text === 'string' ? input.text.trim() : '';
  if (!text) throw new SpeakInputError(400, 'Nothing to say');
  if (text.length > MAX_SPEAK_CHARS) {
    throw new SpeakInputError(400, `Text is over ${MAX_SPEAK_CHARS} characters`);
  }
  const voiceId = input.voiceId || undefined;
  if (voiceId !== undefined && (typeof voiceId !== 'string' || !VOICE_ID.test(voiceId))) {
    throw new SpeakInputError(400, 'Voice id is not valid');
  }

  if (input.provider === 'elevenlabs') {
    const key = elevenLabsKey(env);
    if (!key) throw new SpeakInputError(500, 'ELEVENLABS_API_KEY is not set');
    return {
      url: `https://api.elevenlabs.io/v1/text-to-speech/${voiceId ?? DEFAULT_ELEVENLABS_VOICE}/stream?output_format=mp3_44100_128`,
      init: {
        method: 'POST',
        headers: { 'xi-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({ text, model_id: ELEVENLABS_MODEL }),
      },
    };
  }

  if (input.provider === 'fish') {
    const key = env.FISH_API_KEY;
    if (!key) throw new SpeakInputError(500, 'FISH_API_KEY is not set');
    const body = { text, format: 'mp3', latency: 'low' };
    if (voiceId) body.reference_id = voiceId;
    return {
      url: 'https://api.fish.audio/v1/tts',
      init: {
        method: 'POST',
        headers: {
          authorization: `Bearer ${key}`,
          'content-type': 'application/json',
          model: FISH_MODEL,
        },
        body: JSON.stringify(body),
      },
    };
  }

  throw new SpeakInputError(400, 'Unknown voice provider');
}
