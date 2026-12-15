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
    const home = new URL(redirectUri()).origin;
    if (!code) return Response.redirect(`${home}/?spotify=declined`, 302);
    const result = await finishSignIn(code);
    if (result.ok) return Response.redirect(`${home}/?spotify=connected`, 302);
    // The reason is a short code with no secrets in it; it goes to the logs and to the page.
    console.error(`spotify: sign-in did not finish (${result.why})`);
    return Response.redirect(`${home}/?spotify=failed&why=${encodeURIComponent(result.why)}`, 302);
  },
};
