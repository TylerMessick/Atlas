import { expect, test } from 'vitest';
import { routed, wantsDepth } from './route.js';

async function* from(pieces) {
  for (const piece of pieces) yield piece;
}

async function collect(quick, deep = ['DEEP']) {
  let asked = 0;
  let text = '';
  for await (const piece of routed(from(quick), async function* () {
    asked += 1;
    yield* from(deep);
  })) {
    text += piece;
  }
  return { text, asked };
}

test('a quick answer goes straight through', async () => {
  expect(await collect(['The reading. ', 'It is due first.'])).toEqual({ text: 'The reading. It is due first.', asked: 0 });
});

test('the hand-over marker brings in the deeper answer instead', async () => {
  expect(await collect(['<deeper/>'], ['Here is ', 'the plan.'])).toEqual({ text: 'Here is the plan.', asked: 1 });
});

test('finds the marker when it arrives in pieces or after blank space', async () => {
  expect(await collect(['\n<dee', 'per', '/>'])).toEqual({ text: 'DEEP', asked: 1 });
});

test('text that only starts like the marker is still spoken', async () => {
  expect(await collect(['<', 'deep breath> then go.'])).toEqual({ text: '<deep breath> then go.', asked: 0 });
});

test('knows when he is asking for depth', () => {
  for (const said of ['Go deeper on that.', 'Think it through with me', 'Walk me through containment', 'Give me a deep dive on the Marshall Plan', 'break that down', 'Explain that in depth']) {
    expect(wantsDepth(said)).toBe(true);
  }
  for (const said of ['What time is it?', 'Order the rest.', 'How deep is the pool?', '']) {
    expect(wantsDepth(said)).toBe(false);
  }
});
