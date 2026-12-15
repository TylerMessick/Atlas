import { expect, test } from 'vitest';
import { createSentenceChunker } from './chunker';

function collect(opts?: { minChars?: number; maxChars?: number }) {
  const out: string[] = [];
  const chunker = createSentenceChunker((s) => out.push(s), opts);
  return { out, chunker };
}

test('emits a sentence once it is finished and long enough', () => {
  const { out, chunker } = collect();
  chunker.push('You have three things due tonight. ');
  expect(out).toEqual(['You have three things due tonight.']);
});

test('waits for whitespace after the full stop before emitting', () => {
  const { out, chunker } = collect();
  chunker.push('You have three things due tonight.');
  expect(out).toEqual([]);
  chunker.push(' Next');
  expect(out).toEqual(['You have three things due tonight.']);
});

test('merges a short sentence into the one after it', () => {
  const { out, chunker } = collect();
  chunker.push('Got it. ');
  expect(out).toEqual([]);
  chunker.push('Moving the swim to five works. ');
  expect(out).toEqual(['Got it. Moving the swim to five works.']);
});

test('does not split inside a decimal number', () => {
  const { out, chunker } = collect();
  chunker.push('The route today is about 3.5 miles long. Go easy. ');
  expect(out).toEqual(['The route today is about 3.5 miles long.']);
});

test('does not split a decimal that arrives across two deltas', () => {
  const { out, chunker } = collect();
  chunker.push('The route today is about 3.');
  chunker.push('5 miles long. ');
  expect(out).toEqual(['The route today is about 3.5 miles long.']);
});

test('reassembles deltas that split a word', () => {
  const { out, chunker } = collect();
  chunker.push('Start with the read');
  chunker.push('ing, then the problem set. ');
  expect(out).toEqual(['Start with the reading, then the problem set.']);
});

test('flush emits the trimmed remainder exactly once', () => {
  const { out, chunker } = collect();
  chunker.push('  Two blocks left  ');
  chunker.flush();
  chunker.flush();
  expect(out).toEqual(['Two blocks left']);
});

test('never emits a chunk longer than maxChars and loses no words', () => {
  const { out, chunker } = collect();
  const long = Array.from({ length: 70 }, (_, i) => `item ${i} is ready`).join(', ') + '. ';
  chunker.push(long);
  chunker.flush();
  expect(out.length).toBeGreaterThan(1);
  for (const s of out) expect(s.length).toBeLessThanOrEqual(280);
  expect(out.join(' ')).toBe(long.trim());
});
