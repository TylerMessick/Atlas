import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { NicheCard } from './NicheCards';
import { SAMPLES } from './more.samples';
import { parseVisual } from './visual';
import type { MoreVisual } from './more';

const NICHE = Object.keys(SAMPLES).slice(50);

test('there are twenty niche samples', () => expect(NICHE).toHaveLength(20));

test.each(NICHE)('%s draws its sample', (kind) => {
  const v = parseVisual(JSON.stringify(SAMPLES[kind])) as unknown as MoreVisual;
  const html = renderToStaticMarkup(createElement(NicheCard, { visual: v }));
  expect(html.length).toBeGreaterThan(80);
  expect(html).not.toMatch(/NaN|undefined|Infinity/);
});
