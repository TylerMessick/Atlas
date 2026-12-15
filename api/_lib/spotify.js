import { createHmac, timingSafeEqual } from 'node:crypto';
import { libraryKey } from './library.js';

const STORE_URL = 'https://wubgyuxmcettzeirirlu.supabase.co';
const STATE_TTL_MS = 10 * 60 * 1000;
export const SPOTIFY_SCOPES = 'user-read-playback-state user-modify-playback-state user-read-currently-playing';

/** Must match the redirect address registered on the Spotify app exactly. */
export const redirectUri = (env = process.env) => env.SPOTIFY_REDIRECT_URI || 'https://atlas-pied-nu.vercel.app/api/spotify/callback';

/** Spotify needs its two app keys, plus the store key so the sign-in can be remembered. */
export const spotifyConfigured = (env = process.env) => Boolean(env.SPOTIFY_CLIENT_ID && env.SPOTIFY_CLIENT_SECRET && libraryKey(env));

const sign = (secret, value) => createHmac('sha256', secret).update(value).digest('hex');

/** A short-lived token proving the sign-in was started from an unlocked Atlas. */
export function makeState(secret, now = Date.now()) {
  const issued = String(now);
  return `${issued}.${sign(secret, issued)}`;
}

export function stateIsValid(state, secret, now = Date.now()) {
  const [issued, mac] = String(state ?? '').split('.');
  if (!secret || !issued || !mac || !/^\d+$/.test(issued)) return false;
  const expected = sign(secret, issued);
  if (mac.length !== expected.length || !timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return false;
  const age = now - Number(issued);
  return age >= 0 && age <= STATE_TTL_MS;
}

export function authorizeUrl(state, env = process.env) {
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: env.SPOTIFY_CLIENT_ID,
    scope: SPOTIFY_SCOPES,
    redirect_uri: redirectUri(env),
    state,
  });
  return `https://accounts.spotify.com/authorize?${query}`;
}

// The sign-in is remembered in a private table (public.atlas_secrets) that only the store key can read.
const storeBase = (env) => (env.SUPABASE_URL || STORE_URL).replace(/\/+$/, '');
const storeHeaders = (env) => {
  const key = libraryKey(env);
  return { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' };
};

async function readSecret(name, env, fetcher) {
  const response = await fetcher(`${storeBase(env)}/rest/v1/atlas_secrets?select=value&name=eq.${name}`, { headers: storeHeaders(env) });
  if (!response.ok) return null;
  const rows = await response.json();
  return rows?.[0]?.value ?? null;
}

/** Saves a value; answers with the store's HTTP status so a failure can be explained. */
async function writeSecret(name, value, env, fetcher) {
  const response = await fetcher(`${storeBase(env)}/rest/v1/atlas_secrets?on_conflict=name`, {
    method: 'POST',
    headers: { ...storeHeaders(env), prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ name, value, updated_at: new Date().toISOString() }),
  });
  return response.status;
}

/** Asks Spotify for tokens. Gives back the data, or Spotify's own short error name. */
async function tokenRequest(params, env, fetcher) {
  const basic = Buffer.from(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`).toString('base64');
  const response = await fetcher('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { authorization: `Basic ${basic}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString(),
  });
  const data = await response.json().catch(() => null);
  if (response.ok && data) return { data };
  return { error: typeof data?.error === 'string' ? data.error : `status_${response.status}` };
}

/**
 * Trades the code Spotify sent back for a lasting sign-in and stores it.
 * On failure, `why` names the step that failed: "spotify:<its error>" or "store:<status>".
 */
export async function finishSignIn(code, env = process.env, fetcher = fetch) {
  const { data, error } = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(env) }, env, fetcher);
  if (!data?.refresh_token) return { ok: false, why: `spotify:${error ?? 'no_refresh_token'}` };
  resetSpotifyCache();
  const status = await writeSecret('spotify_refresh', data.refresh_token, env, fetcher);
  return status >= 200 && status < 300 ? { ok: true } : { ok: false, why: `store:${status}` };
}

let cached = { token: '', until: 0 };

export function resetSpotifyCache() {
  cached = { token: '', until: 0 };
}

/** A working access token, or null when he has not connected Spotify. */
export async function accessToken(env = process.env, fetcher = fetch, now = Date.now()) {
  if (cached.token && now < cached.until) return cached.token;
  const refresh = await readSecret('spotify_refresh', env, fetcher);
  if (!refresh) return null;
  const { data, error } = await tokenRequest({ grant_type: 'refresh_token', refresh_token: refresh }, env, fetcher);
  if (!data?.access_token) {
    console.error(`spotify: could not refresh the sign-in (${error ?? 'no access token'})`);
    return null;
  }
  if (data.refresh_token) await writeSecret('spotify_refresh', data.refresh_token, env, fetcher);
  cached = { token: data.access_token, until: now + (Number(data.expires_in) || 3600) * 1000 - 60_000 };
  return cached.token;
}

/** The cover to show on a small card: the smallest picture that is still sharp there, else the largest on offer. */
function coverOf(item) {
  const images = (item.album?.images ?? item.images ?? [])
    .filter((image) => typeof image?.url === 'string' && image.url.startsWith('https://'))
    .sort((a, b) => (Number(a.width) || 0) - (Number(b.width) || 0));
  const pick = images.find((image) => (Number(image.width) || 0) >= 200) ?? images.at(-1);
  return pick ? pick.url : '';
}

export async function nowPlaying(token, fetcher = fetch) {
  const response = await fetcher('https://api.spotify.com/v1/me/player', { headers: { authorization: `Bearer ${token}` } });
  if (response.status === 204 || !response.ok) return null;
  const data = await response.json();
  const item = data?.item;
  if (!item) return null;
  return {
    title: String(item.name ?? ''),
    art: coverOf(item),
    artist: (item.artists ?? [])
      .map((artist) => artist?.name)
      .filter(Boolean)
      .join(', '),
    album: String(item.album?.name ?? ''),
    isPlaying: Boolean(data.is_playing),
    progressMs: Number(data.progress_ms) || 0,
    durationMs: Number(item.duration_ms) || 0,
    device: String(data.device?.name ?? ''),
  };
}

const ACTIONS = { play: ['PUT', 'play'], pause: ['PUT', 'pause'], next: ['POST', 'next'], previous: ['POST', 'previous'], queue: ['POST', 'queue'] };
const KINDS = ['track', 'artist', 'album', 'playlist'];
// Songs lined up behind the one he asked for.
const MORE_BY_ARTIST = 12;

async function search(query, type, limit, headers, fetcher) {
  try {
    const found = await fetcher(`https://api.spotify.com/v1/search?${new URLSearchParams({ q: query, type, limit: String(limit) })}`, { headers });
    if (!found.ok) return [];
    // Spotify leaves gaps in some result lists.
    return ((await found.json())?.[`${type}s`]?.items ?? []).filter((item) => typeof item?.uri === 'string');
  } catch {
    return [];
  }
}

/**
 * What to hand Spotify so the music keeps going. An artist, album or playlist
 * plays as itself. A song is followed by more from the same artist; failing
 * that it carries on into its album; a lone single plays alone.
 */
async function whatToPlay(query, kind, headers, fetcher) {
  if (kind !== 'track') {
    const [found] = await search(query, kind, 3, headers, fetcher);
    return found ? { context_uri: found.uri } : null;
  }
  const [song] = await search(query, 'track', 1, headers, fetcher);
  if (!song) return null;
  const artist = song.artists?.[0]?.name;
  const more = artist ? await search(`artist:"${String(artist).replace(/"/g, '')}"`, 'track', MORE_BY_ARTIST, headers, fetcher) : [];
  const others = more.map((item) => item.uri).filter((uri) => uri !== song.uri);
  if (others.length) return { uris: [song.uri, ...others] };
  if (song.album?.uri && song.album.album_type !== 'single') return { context_uri: song.album.uri, offset: { uri: song.uri } };
  return { uris: [song.uri] };
}

/**
 * One playback action. "play" with a request starts that song, artist, album
 * or playlist; without one it resumes. "queue" adds one song after what is playing.
 */
export async function control(token, action, query, fetcher = fetch, kind = 'track') {
  const step = ACTIONS[action];
  if (!step) return { ok: false, error: 'Unknown music action' };
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  let body;
  let path = step[1];
  if (action === 'queue') {
    if (!query) return { ok: false, error: 'Say which song to add' };
    const [song] = await search(query, 'track', 1, headers, fetcher);
    if (!song) return { ok: false, error: `Nothing found on Spotify for "${query}"` };
    path = `queue?${new URLSearchParams({ uri: song.uri })}`;
  } else if (action === 'play' && query) {
    const what = await whatToPlay(query, KINDS.includes(kind) ? kind : 'track', headers, fetcher);
    if (!what) return { ok: false, error: `Nothing found on Spotify for "${query}"` };
    body = JSON.stringify(what);
  }
  const response = await fetcher(`https://api.spotify.com/v1/me/player/${path}`, { method: step[0], headers, body });
  if (response.ok) return { ok: true };
  if (response.status === 404) return { ok: false, error: 'No active Spotify device. Start Spotify on a device first.' };
  if (response.status === 403) return { ok: false, error: 'Spotify refused that. Playback control needs Premium.' };
  return { ok: false, error: `Spotify: request failed (${response.status})` };
}
