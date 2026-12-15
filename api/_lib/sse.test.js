import { expect, test } from 'vitest';
import { createSseTextParser } from './sse.js';

const event = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
const delta = (text) =>
  event('content_block_delta', { index: 0, delta: { type: 'text_delta', text } });

test('returns the text of each text delta in order', () => {
  const parser = createSseTextParser();
  expect(parser.feed(delta('Hello') + delta(' there'))).toEqual(['Hello', ' there']);
});

test('holds an event split across two chunks until it is whole', () => {
  const whole = delta('Hello');
  const parser = createSseTextParser();
  expect(parser.feed(whole.slice(0, 40))).toEqual([]);
  expect(parser.feed(whole.slice(40))).toEqual(['Hello']);
});

test('ignores events that carry no text', () => {
  const parser = createSseTextParser();
  const noise =
    event('message_start', { message: { id: 'msg_1' } }) +
    event('ping', {}) +
    event('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }) +
    event('content_block_stop', { index: 0 }) +
    event('message_stop', {}) +
    'data: [DONE]\n\n';
  expect(parser.feed(noise)).toEqual([]);
});

test('throws the provider message when the stream carries an error event', () => {
  const parser = createSseTextParser();
  const failure = event('error', { error: { type: 'overloaded_error', message: 'Overloaded' } });
  expect(() => parser.feed(failure)).toThrow('Overloaded');
});
