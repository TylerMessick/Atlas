import { beforeEach, expect, test, vi } from 'vitest';
import { findPicture, pictureQuery, resetPictureCache } from './pictures.js';

const page = (index, title, source, extra = {}) => ({
  pageid: index,
  title,
  index,
  fullurl: `https://en.wikipedia.org/wiki/${title.replace(/ /g, '_')}`,
  ...(source ? { thumbnail: { source, width: 640, height: 480 } } : {}),
  ...extra,
});
const answers = (pages) => vi.fn(async () => Response.json({ query: { pages } }));

beforeEach(() => resetPictureCache());

test('tidies what to look up and refuses nothing or far too much', () => {
  expect(pictureQuery('  Eiffel   Tower ')).toBe('Eiffel Tower');
  expect(pictureQuery('')).toBe('');
  expect(pictureQuery(undefined)).toBe('');
  expect(pictureQuery('x'.repeat(200))).toHaveLength(80);
});

test('asks Wikipedia for freely licensed lead pictures and says who is asking', async () => {
  const fetcher = answers([page(1, 'Eiffel Tower', 'https://upload.wikimedia.org/a.jpg')]);
  await findPicture('Eiffel Tower', fetcher);
  const [url, init] = fetcher.mock.calls[0];
  const asked = new URL(url);
  expect(asked.origin + asked.pathname).toBe('https://en.wikipedia.org/w/api.php');
  expect(asked.searchParams.get('gsrsearch')).toBe('Eiffel Tower');
  expect(asked.searchParams.get('pilicense')).toBe('free');
  expect(asked.searchParams.get('prop')).toContain('pageimages');
  expect(init.headers['user-agent']).toContain('Atlas');
});

test('takes the best match that has a picture', async () => {
  const fetcher = answers([
    page(3, 'Third', 'https://upload.wikimedia.org/c.jpg'),
    page(1, 'No picture', null),
    page(2, 'Eiffel Tower', 'https://upload.wikimedia.org/b.jpg'),
  ]);
  expect(await findPicture('Eiffel Tower', fetcher)).toEqual({
    url: 'https://upload.wikimedia.org/b.jpg',
    title: 'Eiffel Tower',
    page: 'https://en.wikipedia.org/wiki/Eiffel_Tower',
    width: 640,
    height: 480,
  });
});

test('reads the older answer shape too, where pages are keyed by id', async () => {
  const fetcher = vi.fn(async () => Response.json({ query: { pages: { 9: page(1, 'Pangolin', 'https://upload.wikimedia.org/p.jpg') } } }));
  expect((await findPicture('Pangolin', fetcher)).title).toBe('Pangolin');
});

test('only ever hands back a picture hosted by Wikimedia over a secure address', async () => {
  const elsewhere = answers([page(1, 'Odd', 'https://evil.example/a.jpg'), page(2, 'Plain', 'http://upload.wikimedia.org/a.jpg')]);
  expect(await findPicture('Odd', elsewhere)).toBeNull();
  const lookalike = answers([page(1, 'Odd', 'https://upload.wikimedia.org.evil.example/a.jpg')]);
  expect(await findPicture('Lookalike', lookalike)).toBeNull();
});

test('nothing found, a failed request or no connection all come back as no picture', async () => {
  expect(await findPicture('Nothing', vi.fn(async () => Response.json({ batchcomplete: true })))).toBeNull();
  expect(await findPicture('Down', vi.fn(async () => new Response('no', { status: 503 })))).toBeNull();
  expect(
    await findPicture(
      'Offline',
      vi.fn(async () => {
        throw new Error('offline');
      }),
    ),
  ).toBeNull();
});

test('the same lookup is not sent twice', async () => {
  const fetcher = answers([page(1, 'Eiffel Tower', 'https://upload.wikimedia.org/a.jpg')]);
  await findPicture('Eiffel Tower', fetcher);
  await findPicture('eiffel tower', fetcher);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
