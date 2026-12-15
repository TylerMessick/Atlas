import { expect, test } from 'vitest';
import { estimateCost } from './stats';

test('prices an ElevenLabs session from characters spoken, listening time and turns', () => {
  const cost = estimateCost({ speechChars: 1000, provider: 'elevenlabs', sessionSeconds: 3600, turns: 10 });
  expect(cost.voice).toBeCloseTo(0.04, 6);
  expect(cost.ears).toBeCloseTo(0.22, 6);
  expect(cost.brain).toBeCloseTo(0.004, 6);
  expect(cost.total).toBeCloseTo(0.264, 6);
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
