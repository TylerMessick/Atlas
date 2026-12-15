import { expect, test } from 'vitest';
import type { Turn } from '../loop/conversation';
import { computeStats, estimateCost } from './stats';

const turn = (firstAudioMs: number | null, extra: Partial<Turn> = {}): Turn => ({
  user: 'plan my night',
  reply: 'Start with the reading.',
  firstTokenMs: firstAudioMs === null ? null : Math.round(firstAudioMs / 2),
  firstAudioMs,
  interrupted: false,
  ...extra,
});

test('an empty session has no numbers to show', () => {
  expect(computeStats([])).toEqual({
    turns: 0,
    answered: 0,
    lastMs: null,
    medianMs: null,
    firstTokenMedianMs: null,
    withinTargetPct: null,
    interruptions: 0,
    heardWords: 0,
    spokenWords: 0,
    histogram: [0, 0, 0, 0, 0, 0],
  });
});

test('summarises response times over the turns that reached audio', () => {
  const stats = computeStats([
    turn(400),
    turn(900),
    turn(1200),
    turn(null, { interrupted: true, reply: '' }),
    turn(2500),
  ]);
  expect(stats.turns).toBe(5);
  expect(stats.answered).toBe(4);
  expect(stats.lastMs).toBe(2500);
  expect(stats.medianMs).toBe(1050);
  expect(stats.firstTokenMedianMs).toBe(525);
  expect(stats.withinTargetPct).toBe(50);
  expect(stats.interruptions).toBe(1);
  // Buckets: under 500, 750, 1000, 1500, 2000, and 2000 or more.
  expect(stats.histogram).toEqual([1, 0, 1, 1, 0, 1]);
});

test('a response at exactly the target counts as within it', () => {
  expect(computeStats([turn(1000)]).withinTargetPct).toBe(100);
});

test('counts the words he said and the words Atlas said', () => {
  const stats = computeStats([
    turn(500, { user: 'plan my night', reply: 'Start with the reading.' }),
    turn(600, { user: 'then what', reply: 'Problem set, then sleep.' }),
  ]);
  expect(stats.heardWords).toBe(5);
  expect(stats.spokenWords).toBe(8);
});

test('prices an ElevenLabs session from characters spoken, listening time and turns', () => {
  const cost = estimateCost({ speechChars: 1000, provider: 'elevenlabs', sessionSeconds: 3600, turns: 10 });
  expect(cost.voice).toBeCloseTo(0.04, 6);
  expect(cost.ears).toBeCloseTo(0.22, 6);
  expect(cost.brain).toBeCloseTo(0.002, 6);
  expect(cost.total).toBeCloseTo(0.262, 6);
});

test('prices Fish Audio speech at its lower rate', () => {
  const cost = estimateCost({ speechChars: 1000, provider: 'fish', sessionSeconds: 0, turns: 0 });
  expect(cost.voice).toBeCloseTo(0.015, 6);
});

test('projects a month of 30 minutes a day from the session so far', () => {
  // Ten minutes that cost 10 cents is a cent a minute: 900 minutes is 9 dollars.
  const cost = estimateCost({ speechChars: 1583, provider: 'elevenlabs', sessionSeconds: 600, turns: 0 });
  expect(cost.total).toBeCloseTo(0.1, 3);
  expect(cost.monthAt30Min).toBeCloseTo(9, 1);
});

test('makes no monthly projection from under thirty seconds of session', () => {
  expect(estimateCost({ speechChars: 200, provider: 'elevenlabs', sessionSeconds: 20, turns: 1 }).monthAt30Min).toBeNull();
});
