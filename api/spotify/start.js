import { checkPasscode } from '../_lib/auth.js';
import { json } from '../_lib/http.js';
import { authorizeUrl, makeState, spotifyConfigured } from '../_lib/spotify.js';

/** POST -> {url}: where to send him to sign in to Spotify. Only an unlocked Atlas can ask. */
export default {
  async fetch(request) {
    const denied = checkPasscode(request);
    if (denied) return denied;
    if (request.method !== 'POST') return json(405, { error: 'Use POST' });
    if (!spotifyConfigured()) return json(500, { error: 'Spotify keys or the store key are not set' });
    return json(200, { url: authorizeUrl(makeState(process.env.ATLAS_PASSCODE)) });
  },
};
