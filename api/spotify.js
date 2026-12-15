import { checkPasscode } from './_lib/auth.js';
import { json, readJson } from './_lib/http.js';
import { accessToken, control, nowPlaying, spotifyConfigured } from './_lib/spotify.js';

/** GET -> {connected, playing}. POST {action, query?, kind?} -> one playback action. */
export default {
  async fetch(request) {
    const denied = checkPasscode(request);
    if (denied) return denied;
    if (!spotifyConfigured()) return json(200, { connected: false });
    const token = await accessToken();
    if (request.method === 'GET') {
      return token ? json(200, { connected: true, playing: await nowPlaying(token) }) : json(200, { connected: false });
    }
    if (request.method !== 'POST') return json(405, { error: 'Use GET or POST' });
    if (!token) return json(400, { error: 'Spotify is not connected. Connect it in Connections.' });
    const body = await readJson(request);
    const action = typeof body?.action === 'string' ? body.action : '';
    const query = typeof body?.query === 'string' ? body.query.trim().slice(0, 120) : '';
    const kind = typeof body?.kind === 'string' ? body.kind : 'track';
    const result = await control(token, action, query || undefined, fetch, kind);
    return result.ok ? json(200, { ok: true }) : json(409, { error: result.error });
  },
};
