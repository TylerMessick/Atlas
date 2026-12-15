import { checkPasscode } from './_lib/auth.js';
import { json, upstreamError } from './_lib/http.js';
import { elevenLabsKey } from './_lib/keys.js';

/** GET -> [{id, name}] for the voices saved in Tyler's ElevenLabs account. */
export default {
  async fetch(request) {
    const denied = checkPasscode(request);
    if (denied) return denied;
    if (request.method !== 'GET') return json(405, { error: 'Use GET' });
    const key = elevenLabsKey();
    if (!key) return json(500, { error: 'ELEVENLABS_API_KEY is not set' });

    const upstream = await fetch('https://api.elevenlabs.io/v1/voices', {
      headers: { 'xi-api-key': key },
    });
    if (!upstream.ok) return upstreamError(upstream, 'ElevenLabs');
    const data = await upstream.json();
    const voices = Array.isArray(data?.voices) ? data.voices : [];
    return json(
      200,
      voices
        .filter((voice) => typeof voice?.voice_id === 'string')
        .map((voice) => ({ id: voice.voice_id, name: String(voice.name ?? voice.voice_id) })),
    );
  },
};
