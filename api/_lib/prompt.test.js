import { expect, test } from 'vitest';
import { ATLAS_SYSTEM_PROMPT } from './prompt.js';

// The page looks for this exact tag in the reply stream (src/loop/splitter.ts).
test('tells the brain how to put a graphic on the screen', () => {
  expect(ATLAS_SYSTEM_PROMPT).toContain('<visual>');
  expect(ATLAS_SYSTEM_PROMPT).toContain('</visual>');
});

test('keeps the conversation in English', () => {
  expect(ATLAS_SYSTEM_PROMPT).toContain('English only');
});
