import { expect, test, vi } from 'vitest';
import { authorizeUrl, control, finishSignIn, makeState, nowPlaying, stateIsValid } from './spotify.js';

const env = { SPOTIFY_CLIENT_ID: 'cid', SPOTIFY_CLIENT_SECRET: 'sec' };

test('a sign-in state is accepted only untouched and within ten minutes', () => {
  const state = makeState('pass', 1_000_000);
  expect(stateIsValid(state, 'pass', 1_000_000 + 60_000)).toBe(true);
  expect(stateIsValid(state, 'other', 1_000_000 + 60_000)).toBe(false);
  expect(stateIsValid(`${state}0`, 'pass', 1_000_000 + 60_000)).toBe(false);
  expect(stateIsValid(state, 'pass', 1_000_000 + 11 * 60_000)).toBe(false);
  expect(stateIsValid(undefined, 'pass')).toBe(false);
});

test('the sign-in address names the app, the scopes and where to come back to', () => {
  const url = new URL(authorizeUrl('st', env));
  expect(url.origin + url.pathname).toBe('https://accounts.spotify.com/authorize');
  expect(url.searchParams.get('client_id')).toBe('cid');
  expect(url.searchParams.get('redirect_uri')).toBe('https://atlas-pied-nu.vercel.app/api/spotify/callback');
  expect(url.searchParams.get('scope')).toContain('user-modify-playback-state');
  expect(url.searchParams.get('state')).toBe('st');
});

test('pause, next and previous go to the matching player endpoint', async () => {
  const fetcher = vi.fn(async () => new Response(null, { status: 204 }));
  expect(await control('tok', 'pause', undefined, fetcher)).toEqual({ ok: true });
  expect(await control('tok', 'next', undefined, fetcher)).toEqual({ ok: true });
  expect(fetcher.mock.calls.map(([url, init]) => `${init.method} ${url}`)).toEqual([
    'PUT https://api.spotify.com/v1/me/player/pause',
    'POST https://api.spotify.com/v1/me/player/next',
  ]);
  expect(fetcher.mock.calls[0][1].headers.authorization).toBe('Bearer tok');
});

test('play with a request searches first and plays the top track', async () => {
  const fetcher = vi.fn(async (url) =>
    String(url).includes('/v1/search') ? Response.json({ tracks: { items: [{ uri: 'spotify:track:1' }] } }) : new Response(null, { status: 204 }),
  );
  expect(await control('tok', 'play', 'lose yourself', fetcher)).toEqual({ ok: true });
  expect(String(fetcher.mock.calls[0][0])).toContain('q=lose+yourself');
  expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual({ uris: ['spotify:track:1'] });
});

test('explains the failures he can act on', async () => {
  const status = (code) => vi.fn(async () => new Response(null, { status: code }));
  expect((await control('tok', 'pause', undefined, status(404))).error).toContain('No active Spotify device');
  expect((await control('tok', 'pause', undefined, status(403))).error).toContain('Premium');
  expect(await control('tok', 'dance', undefined, status(204))).toEqual({ ok: false, error: 'Unknown music action' });
});

test('reads what is playing, or nothing', async () => {
  const playing = vi.fn(async () =>
    Response.json({ is_playing: true, progress_ms: 30000, device: { name: 'iPhone' }, item: { name: 'Song', duration_ms: 200000, artists: [{ name: 'A' }, { name: 'B' }], album: { name: 'Album' } } }),
  );
  expect(await nowPlaying('tok', playing)).toEqual({ title: 'Song', artist: 'A, B', album: 'Album', art: '', isPlaying: true, progressMs: 30000, durationMs: 200000, device: 'iPhone' });
  expect(await nowPlaying('tok', vi.fn(async () => new Response(null, { status: 204 })))).toBeNull();
});

const signInEnv = { ...env, SUPABASE_SECRET_KEY: 's' };

test('a finished sign-in is saved', async () => {
  const fetcher = vi.fn(async (url) =>
    String(url).includes('accounts.spotify.com') ? Response.json({ access_token: 'a', refresh_token: 'r' }) : new Response(null, { status: 201 }),
  );
  expect(await finishSignIn('code', signInEnv, fetcher)).toEqual({ ok: true });
  expect(JSON.parse(fetcher.mock.calls[1][1].body).value).toBe('r');
});

test('says why a sign-in did not finish: Spotify refused it, or it could not be saved', async () => {
  const refused = vi.fn(async () => Response.json({ error: 'invalid_grant' }, { status: 400 }));
  expect(await finishSignIn('code', signInEnv, refused)).toEqual({ ok: false, why: 'spotify:invalid_grant' });
  const unsaved = vi.fn(async (url) =>
    String(url).includes('accounts.spotify.com') ? Response.json({ access_token: 'a', refresh_token: 'r' }) : new Response(null, { status: 401 }),
  );
  expect(await finishSignIn('code', signInEnv, unsaved)).toEqual({ ok: false, why: 'store:401' });
});

const withImages = (images, extra = {}) =>
  vi.fn(async () => Response.json({ is_playing: true, item: { name: 'Song', duration_ms: 1, artists: [], album: { name: 'Album', images }, ...extra } }));

test('what is playing comes with its cover, at a size that suits a small card', async () => {
  const images = [
    { url: 'https://i.scdn.co/image/big', width: 640 },
    { url: 'https://i.scdn.co/image/mid', width: 300 },
    { url: 'https://i.scdn.co/image/tiny', width: 64 },
  ];
  expect((await nowPlaying('tok', withImages(images))).art).toBe('https://i.scdn.co/image/mid');
  // Only a tiny one on offer: take the largest there is.
  expect((await nowPlaying('tok', withImages([images[2]]))).art).toBe('https://i.scdn.co/image/tiny');
});

test('a podcast episode uses its own picture, and anything that is not a secure address is left out', async () => {
  const episode = vi.fn(async () => Response.json({ is_playing: true, item: { name: 'Episode', duration_ms: 1, images: [{ url: 'https://i.scdn.co/image/show', width: 300 }] } }));
  expect((await nowPlaying('tok', episode)).art).toBe('https://i.scdn.co/image/show');
  expect((await nowPlaying('tok', withImages([{ url: 'http://i.scdn.co/image/plain', width: 300 }]))).art).toBe('');
  expect((await nowPlaying('tok', withImages([{ url: 'javascript:alert(1)', width: 300 }]))).art).toBe('');
});
