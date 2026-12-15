import { checkPasscode } from './_lib/auth.js';
import { json, upstreamError } from './_lib/http.js';
import { elevenLabsKey } from './_lib/keys.js';

/**
 * POST -> {token}. A single-use token lets the browser open the live
 * transcription socket without ever holding the ElevenLabs key.
 */
export default {
  async fetch(request) {
    const denied = checkPasscode(request);
    if (denied) return denied;
    if (request.method !== 'POST') return json(405, { error: 'Use POST' });
    const key = elevenLabsKey();
    if (!key) return json(500, { error: 'ELEVENLABS_API_KEY is not set' });

    const upstream = await fetch('https://api.elevenlabs.io/v1/single-use-token/realtime_scribe', {
      method: 'POST',
      headers: { 'xi-api-key': key },
    });
    if (!upstream.ok) return upstreamError(upstream, 'ElevenLabs');
    const data = await upstream.json();
    if (typeof data?.token !== 'string') return json(502, { error: 'ElevenLabs: no token in the response' });
    return json(200, { token: data.token });
  },
};
