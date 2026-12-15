import { json } from '../_lib/http.js';
import { finishSignIn, redirectUri, spotifyConfigured, stateIsValid } from '../_lib/spotify.js';

/**
 * GET: where Spotify sends him back after sign-in. There is no passcode header on a
 * redirect, so the signed state from /api/spotify/start is what proves it is his.
 */
export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (!spotifyConfigured() || !stateIsValid(url.searchParams.get('state'), process.env.ATLAS_PASSCODE)) {
      return json(400, { error: 'This sign-in link is not valid or has expired. Start again from Connections.' });
    }
    const code = url.searchParams.get('code');
    const outcome = code ? ((await finishSignIn(code)) ? 'connected' : 'failed') : 'declined';
    return Response.redirect(`${new URL(redirectUri()).origin}/?spotify=${outcome}`, 302);
  },
};
