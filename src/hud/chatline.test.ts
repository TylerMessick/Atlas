import { expect, test } from 'vitest';
import { answerLine } from './chatline';

test('a typed answer is shown as it was written', () => {
  expect(answerLine({ reply: 'Three things tomorrow.' })).toBe('Three things tomorrow.');
});

test('an answer that was only a graphic says what went up instead of claiming nothing came back', () => {
  expect(answerLine({ reply: '', visuals: ['{"type":"timeline","title":"Next two weeks","steps":[{"label":"a"},{"label":"b"}]}'] })).toBe('On your screen: Next two weeks.');
  expect(answerLine({ reply: '', visuals: ['{"type":"list","title":"A","items":["x"]}', '{"type":"note","title":"B","body":"y"}'] })).toBe('On your screen: A, B.');
  expect(answerLine({ reply: '', visuals: ['{"type":"clear"}'] })).toBe('Screen cleared.');
  expect(answerLine({ reply: '', visuals: ['{"type":"keep","title":"Tonight"}'] })).toBe('Keeping Tonight on screen.');
  expect(answerLine({ reply: '', visuals: ['{"type":"release","title":"Tonight"}'] })).toBe('Tonight is no longer kept.');
});

test('a failure gives its reason, and a truly empty answer says so and what to do', () => {
  expect(answerLine({ reply: '', error: 'Claude: overloaded' })).toBe('Could not answer: Claude: overloaded');
  expect(answerLine({ reply: '', visuals: ['not json'] })).toBe('No answer came back. Try again.');
  expect(answerLine({ reply: '' })).toBe('No answer came back. Try again.');
});
