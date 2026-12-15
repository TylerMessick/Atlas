import { checkPasscode } from './_lib/auth.js';
import { json } from './_lib/http.js';
import { elevenLabsKey } from './_lib/keys.js';
import { libraryKey } from './_lib/library.js';
import { spotifyConfigured } from './_lib/spotify.js';

/** GET -> which built-in services have a key set. Says yes or no, never the key. */
export default {
  async fetch(request) {
    const denied = checkPasscode(request);
    if (denied) return denied;
    if (request.method !== 'GET') return json(405, { error: 'Use GET' });
    return json(200, {
      claude: Boolean(process.env.ANTHROPIC_API_KEY),
      elevenlabs: Boolean(elevenLabsKey()),
      fish: Boolean(process.env.FISH_API_KEY),
      library: Boolean(libraryKey()),
      spotify: spotifyConfigured(),
    });
  },
};
