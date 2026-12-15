import { expect, test } from 'vitest';
import { buildSpeakRequest } from './speak-request.js';

const env = { ELEVENLABS_API_KEY: 'el-key', FISH_API_KEY: 'fish-key' };

function refusal(input, withEnv = env) {
  try {
    buildSpeakRequest(input, withEnv);
  } catch (error) {
    return { status: error.status, message: error.message };
  }
  return null;
}

test('builds the ElevenLabs streaming request for v4 Turbo', () => {
  const { url, init } = buildSpeakRequest(
    { provider: 'elevenlabs', text: 'Hello there.', voiceId: 'abcdEFGH1234' },
    env,
  );
  expect(url).toBe(
    'https://api.elevenlabs.io/v1/text-to-speech/abcdEFGH1234/stream?output_format=mp3_44100_128',
  );
  expect(init.method).toBe('POST');
  expect(init.headers['xi-api-key']).toBe('el-key');
  expect(JSON.parse(init.body)).toEqual({ text: 'Hello there.', model_id: 'eleven_v4_turbo' });
});

test('uses the default ElevenLabs voice when none is given', () => {
  const { url } = buildSpeakRequest({ provider: 'elevenlabs', text: 'Hello there.' }, env);
  expect(url).toContain('/text-to-speech/fzpMD3Ri4HcPz6BwgeHV/stream');
});

test('builds the Fish Audio request with the s2.1-pro model header', () => {
  const { url, init } = buildSpeakRequest({ provider: 'fish', text: 'Hello there.' }, env);
  expect(url).toBe('https://api.fish.audio/v1/tts');
  expect(init.headers.authorization).toBe('Bearer fish-key');
  expect(init.headers.model).toBe('s2.1-pro');
  expect(JSON.parse(init.body)).toEqual({ text: 'Hello there.', format: 'mp3', latency: 'low' });
});

test('sends a Fish voice id as reference_id when one is given', () => {
  const { init } = buildSpeakRequest(
    { provider: 'fish', text: 'Hello there.', voiceId: '9a9cf47702da476aa4629e2506d4a857' },
    env,
  );
  expect(JSON.parse(init.body).reference_id).toBe('9a9cf47702da476aa4629e2506d4a857');
});

test('refuses a voice id that carries path characters', () => {
  expect(refusal({ provider: 'elevenlabs', text: 'Hi there.', voiceId: '../x' }).status).toBe(400);
});

test('refuses text over 600 characters', () => {
  expect(refusal({ provider: 'elevenlabs', text: 'a'.repeat(601) }).status).toBe(400);
});

test('refuses empty text', () => {
  expect(refusal({ provider: 'elevenlabs', text: '   ' }).status).toBe(400);
});

test('refuses a provider it does not know', () => {
  expect(refusal({ provider: 'other', text: 'Hi there.' }).status).toBe(400);
});

test('names the missing key when a provider is not configured', () => {
  expect(refusal({ provider: 'fish', text: 'Hi there.' }, { ELEVENLABS_API_KEY: 'el-key' })).toEqual({
    status: 500,
    message: 'FISH_API_KEY is not set',
  });
});

test('uses the ElevenLabs key when it is saved with an extra underscore in its name', () => {
  const built = buildSpeakRequest({ text: 'Hi', provider: 'elevenlabs' }, { ELEVEN_LABS_API_KEY: 'k' });
  expect(built.init.headers['xi-api-key']).toBe('k');
});
