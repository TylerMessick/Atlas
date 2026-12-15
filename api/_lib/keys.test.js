import { expect, test } from 'vitest';
import { elevenLabsKey } from './keys.js';

test('reads the ElevenLabs key under its usual name', () => {
  expect(elevenLabsKey({ ELEVENLABS_API_KEY: 'a', ELEVEN_LABS_API_KEY: 'b' })).toBe('a');
});

test('also accepts the name spelled with an extra underscore', () => {
  expect(elevenLabsKey({ ELEVEN_LABS_API_KEY: 'b' })).toBe('b');
});

test('is empty when neither is set', () => {
  expect(elevenLabsKey({})).toBe('');
});
