import { expect, test } from 'vitest';
import { MORE } from './more';
import { SAMPLES } from './more.samples';
import { parseVisual } from './visual';
import { caffeineAt, clock, compassName, cssPer100, ev100, gradeMath, windParts } from './NicheCards';

test('there are seventy new kinds, each with a sample', () => {
  expect(Object.keys(MORE)).toHaveLength(70);
  expect(Object.keys(SAMPLES).sort()).toEqual(Object.keys(MORE).sort());
});

test.each(Object.keys(MORE))('%s reads its sample and reads the same again from storage', (kind) => {
  const first = parseVisual(JSON.stringify(SAMPLES[kind]));
  expect(first, kind).not.toBeNull();
  expect(first?.type).toBe(kind);
  const again = parseVisual(JSON.stringify(first));
  expect(again).toEqual(first);
});

test.each(Object.keys(MORE))('%s with nothing in it is not drawn', (kind) => {
  if (kind === 'matrix') {
    expect(parseVisual('{"type":"matrix"}')).toBeNull();
    return;
  }
  expect(parseVisual(JSON.stringify({ type: kind, title: 'Empty' }))).toBeNull();
});

test('junk is dropped and limits hold', () => {
  const v = parseVisual(JSON.stringify({ type: 'leaderboard', rows: Array.from({ length: 40 }, (_, i) => ({ name: `P${i}`, value: i, evil: '<script>' })) }));
  expect(v?.type).toBe('leaderboard');
  const rows = (v as unknown as { rows: Array<Record<string, unknown>> }).rows;
  expect(rows).toHaveLength(15);
  expect(rows[0]).toEqual({ name: 'P0', value: '0' });
  expect(parseVisual('{"type":"gauge","value":5,"min":10,"max":10}')).toBeNull();
  expect(parseVisual('{"type":"countdown","date":"2027-02-30"}')).toBeNull();
  expect(parseVisual('{"type":"decision","options":["A","B"],"criteria":[{"name":"x","weight":2,"scores":[1]}]}')).toBeNull();
});

test('the niche cards work out their numbers', () => {
  expect(clock(526 * 13.1)).toBe('1:54:51');
  expect(clock(59.6)).toBe('1:00');
  expect(cssPer100(470, 222)).toBe(124);
  expect(compassName(300)).toBe('WNW');
  expect(windParts(270, 270, 10)).toEqual({ head: 10, cross: 0, side: 'right' });
  expect(windParts(90, 270, 10).head).toBe(-10);
  expect(windParts(0, 270, 10)).toEqual({ head: 0, cross: 10, side: 'right' });
  expect(Math.round(caffeineAt([{ at: '06:00', mg: 200 }], 11 * 60, 5))).toBe(100);
  expect(caffeineAt([{ at: '12:00', mg: 200 }], 11 * 60, 5)).toBe(0);
  expect(ev100(16, '1/100', 100)).toBe(14.6);
  expect(ev100(2.8, 'fast', 100)).toBeNull();
  const g = gradeMath([{ weight: 50, score: 80 }, { weight: 50 }], 90);
  expect(g).toMatchObject({ now: 80, need: 100 });
  expect(gradeMath([{ weight: 100, score: 95 }], 90).need).toBeNull();
});

test('niche cards turn away what cannot be right', () => {
  expect(parseVisual('{"type":"css","t400":400,"t200":420}')).toBeNull();
  expect(parseVisual('{"type":"phonetic","text":"!!"}')).toBeNull();
  expect(parseVisual('{"type":"grades","items":[{"label":"x","weight":0}]}')).toBeNull();
  expect(parseVisual('{"type":"caffeine","doses":[{"at":"08:00","mg":100}]}')).toBeNull();
});
