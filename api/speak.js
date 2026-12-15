import { checkPasscode } from './_lib/auth.js';
import { json, readJson, upstreamError } from './_lib/http.js';
import { SpeakInputError, buildSpeakRequest } from './_lib/speak-request.js';

/** POST {text, provider, voiceId?} -> that sentence as streamed mp3. */
export default {
  async fetch(request) {
    const denied = checkPasscode(request);
    if (denied) return denied;
    if (request.method !== 'POST') return json(405, { error: 'Use POST' });

    const body = await readJson(request);
    let built;
    try {
      built = buildSpeakRequest(body);
    } catch (error) {
      if (error instanceof SpeakInputError) return json(error.status, { error: error.message });
      throw error;
    }

    const upstream = await fetch(built.url, { ...built.init, signal: request.signal });
    if (!upstream.ok || !upstream.body) {
      return upstreamError(upstream, body.provider === 'fish' ? 'Fish Audio' : 'ElevenLabs');
    }
    return new Response(upstream.body, {
      headers: { 'content-type': 'audio/mpeg', 'cache-control': 'no-store' },
    });
  },
};
