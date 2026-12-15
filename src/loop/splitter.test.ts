import { expect, test } from 'vitest';
import { createReplySplitter } from './splitter';

function run(deltas: string[]) {
  const text: string[] = [];
  const visuals: string[] = [];
  const splitter = createReplySplitter(
    (t) => text.push(t),
    (_tag, body) => visuals.push(body),
  );
  for (const delta of deltas) splitter.push(delta);
  splitter.flush();
  return { spoken: text.join(''), visuals };
}

test('passes plain speech straight through', () => {
  expect(run(['The reading. ', 'It is due first.'])).toEqual({ spoken: 'The reading. It is due first.', visuals: [] });
});

test('does not hold speech back when no tag can be starting', () => {
  const text: string[] = [];
  const splitter = createReplySplitter((t) => text.push(t), () => {});
  splitter.push('Hello there');
  expect(text.join('')).toBe('Hello there');
});

test('takes the graphic out of the speech', () => {
  expect(run(['Reading first. ', '<visual>{"type":"list"}</visual>'])).toEqual({
    spoken: 'Reading first. ',
    visuals: ['{"type":"list"}'],
  });
});

test('finds a tag that arrives in pieces', () => {
  expect(run(['Reading first.\n<vi', 'sual>{"type":', '"clear"}</vis', 'ual>'])).toEqual({
    spoken: 'Reading first.\n',
    visuals: ['{"type":"clear"}'],
  });
});

test('speaks a less-than sign that is not the tag', () => {
  expect(run(['Three is < five, and <v', 'ery> is not ours.']).spoken).toBe('Three is < five, and <very> is not ours.');
});

test('drops a graphic that never closes', () => {
  expect(run(['Ok. <visual>{"type":"li'])).toEqual({ spoken: 'Ok. ', visuals: [] });
});

test('words that come after a graphic are still spoken, so an answer is never lost to the order it was written in', () => {
  expect(run(['Ok. <visual>{"type":"clear"}</visual> trailing words'])).toEqual({
    spoken: 'Ok. trailing words',
    visuals: ['{"type":"clear"}'],
  });
});

test('a reply that opens with the graphic still has its words spoken', () => {
  expect(run(['<visual>{"type":"clear"}</vis', 'ual>\nYou have three ', 'things tomorrow.'])).toEqual({
    spoken: 'You have three things tomorrow.',
    visuals: ['{"type":"clear"}'],
  });
});

test('blank lines and code-fence marks left around a graphic are not spoken', () => {
  expect(run(['Done.\n<visual>{"type":"clear"}</visual>\n', '```\n'])).toEqual({ spoken: 'Done.\n', visuals: ['{"type":"clear"}'] });
  expect(run(['<visual>{"type":"clear"}</visual>\n\n<visual>{"type":"clear"}</visual>  '])).toEqual({ spoken: '', visuals: ['{"type":"clear"}', '{"type":"clear"}'] });
});

test('hands over a log request and a graphic from the same reply, each under its own tag', () => {
  const blocks: Array<[string, string]> = [];
  const text: string[] = [];
  const splitter = createReplySplitter(
    (t) => text.push(t),
    (tag, body) => blocks.push([tag, body]),
  );
  splitter.push('Logged. <log>{"text":"Bench 185 x 5"}</lo');
  splitter.push('g>\n<visual>{"type":"clear"}</visual>');
  splitter.flush();
  expect(text.join('')).toBe('Logged. ');
  expect(blocks).toEqual([
    ['log', '{"text":"Bench 185 x 5"}'],
    ['visual', '{"type":"clear"}'],
  ]);
});

test('hands over a music request under its own tag', () => {
  const blocks: Array<[string, string]> = [];
  const splitter = createReplySplitter(
    () => {},
    (tag, body) => blocks.push([tag, body]),
  );
  splitter.push('On it. <music>{"action":"pause"}</music>');
  splitter.flush();
  expect(blocks).toEqual([['music', '{"action":"pause"}']]);
});

test('keeps a request to remember or forget out of speech and hands it over by name', () => {
  const blocks: Array<[string, string]> = [];
  const text: string[] = [];
  const splitter = createReplySplitter(
    (t) => text.push(t),
    (tag, body) => blocks.push([tag, body]),
  );
  for (const delta of ['Got it.\n<rem', 'ember>{"kind":"rule","text":"Be brief."}</remember>\n<forget>{"id":4}</for', 'get>']) splitter.push(delta);
  splitter.flush();
  expect(text.join('')).toBe('Got it.\n');
  expect(blocks).toEqual([
    ['remember', '{"kind":"rule","text":"Be brief."}'],
    ['forget', '{"id":4}'],
  ]);
});
