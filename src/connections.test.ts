import { expect, test } from 'vitest';
import { addConnection, removeConnection, type Connection } from './connections';

const strava: Connection = { name: 'Strava', url: 'https://strava.example.com/mcp' };

test('adds a connection, trimming what he typed', () => {
  expect(addConnection([], { name: ' Strava ', url: ' https://strava.example.com/mcp ', token: ' abc ' })).toEqual({
    list: [{ ...strava, token: 'abc' }],
  });
});

test('leaves an empty token out', () => {
  expect(addConnection([], { ...strava, token: '  ' })).toEqual({ list: [strava] });
});

test('explains what is wrong instead of adding it', () => {
  expect(addConnection([], { name: '', url: strava.url })).toEqual({ error: 'Give it a name.' });
  expect(addConnection([], { name: 'a/b', url: strava.url })).toEqual({ error: 'Use letters, numbers, spaces and dashes in the name.' });
  expect(addConnection([], { name: 'Strava', url: 'http://strava.example.com' })).toEqual({ error: 'The address has to start with https://' });
  expect(addConnection([], { name: 'Strava', url: 'strava' })).toEqual({ error: 'The address has to start with https://' });
  expect(addConnection([strava], { name: 'strava', url: strava.url })).toEqual({ error: 'Strava is already connected.' });
});

test('stops at eight connections', () => {
  const full = Array.from({ length: 8 }, (_, i) => ({ name: `S${i}`, url: strava.url }));
  expect(addConnection(full, strava)).toEqual({ error: 'Eight connections is the limit. Remove one first.' });
});

test('removes a connection by name', () => {
  expect(removeConnection([strava, { name: 'Spotify', url: 'https://spotify.example.com/mcp' }], 'Strava')).toEqual([
    { name: 'Spotify', url: 'https://spotify.example.com/mcp' },
  ]);
});
