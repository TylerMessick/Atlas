import { expect, test } from 'vitest';
import { cleanConnections } from './connections.js';

test('no connections is fine', () => {
  expect(cleanConnections(undefined)).toEqual([]);
  expect(cleanConnections([])).toEqual([]);
});

test('keeps a valid connection and gives it a plain server name', () => {
  expect(cleanConnections([{ name: 'Google Drive', url: 'https://drive.example.com/mcp', token: ' abc ' }])).toEqual([
    { name: 'google-drive', label: 'Google Drive', url: 'https://drive.example.com/mcp', token: 'abc' },
  ]);
});

test('leaves the token out when there is none', () => {
  expect(cleanConnections([{ name: 'Strava', url: 'https://strava.example.com/mcp', token: '' }])).toEqual([
    { name: 'strava', label: 'Strava', url: 'https://strava.example.com/mcp' },
  ]);
});

test('refuses anything that is not a list of https connections with plain names', () => {
  const ok = { name: 'Strava', url: 'https://strava.example.com/mcp' };
  for (const bad of [
    'strava',
    [{ ...ok, url: 'http://strava.example.com/mcp' }],
    [{ ...ok, url: 'not a url' }],
    [{ ...ok, name: 'bad/name' }],
    [{ ...ok, name: '' }],
    [{ ...ok, token: 'x'.repeat(4001) }],
    [ok, { ...ok, name: 'strava' }],
    Array.from({ length: 9 }, (_, i) => ({ ...ok, name: `S${i}` })),
  ]) {
    expect(cleanConnections(bad)).toBeNull();
  }
});
