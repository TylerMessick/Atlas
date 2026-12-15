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

const ev = (name, data) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;

test('notes how a reply was built and why it stopped, without keeping any of its words', () => {
  const seen = {};
  const parser = createSseTextParser(seen);
  const texts = parser.feed(
    ev('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'server_tool_use', name: 'web_search' } }) +
      ev('content_block_start', { type: 'content_block_start', index: 1, content_block: { type: 'web_search_tool_result' } }) +
      ev('content_block_start', { type: 'content_block_start', index: 2, content_block: { type: 'text', text: '' } }) +
      ev('content_block_delta', { type: 'content_block_delta', index: 2, delta: { type: 'text_delta', text: 'Hello.' } }) +
      ev('message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 42 } }),
  );
  expect(texts).toEqual(['Hello.']);
  expect(seen).toEqual({ blocks: ['server_tool_use:web_search', 'web_search_tool_result', 'text'], stop: 'end_turn', out: 42 });
});

test('a reply with no words at all is plain to see afterwards', () => {
  const seen = {};
  createSseTextParser(seen).feed(
    ev('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'server_tool_use', name: 'web_search' } }) +
      ev('message_delta', { type: 'message_delta', delta: { stop_reason: 'pause_turn' }, usage: { output_tokens: 18 } }),
  );
  expect(seen).toEqual({ blocks: ['server_tool_use:web_search'], stop: 'pause_turn', out: 18 });
});
