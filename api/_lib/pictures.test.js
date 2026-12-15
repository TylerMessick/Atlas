import { beforeEach, expect, test, vi } from 'vitest';
import { findPagePicture, findPicture, isPublicAddress, pageAddress, pictureQuery, resetPictureCache } from './pictures.js';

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

// ---- Pictures taken from a web page he was pointed to (products, news, anything Wikipedia does not hold) ----

const html = (head) => new Response(`<!doctype html><html><head>${head}</head><body>hi</body></html>`, { headers: { 'content-type': 'text/html; charset=utf-8' } });
const publicHost = vi.fn(async () => [{ address: '93.184.216.34', family: 4 }]);
const from = (respond, lookup = publicHost) => ({ fetcher: vi.fn(async (url, init) => respond(String(url), init)), lookup });

test('a page address is accepted only when it is an ordinary secure web address', () => {
  expect(pageAddress('https://www.nike.com/t/pegasus-41?color=blue#reviews')).toBe('https://www.nike.com/t/pegasus-41?color=blue');
  for (const bad of [
    'http://www.nike.com/t/pegasus',
    'https://localhost/admin',
    'https://intranet/page',
    'https://10.0.0.5/page',
    'https://[::1]/page',
    'https://shop.example:8443/page',
    'https://user:pass@shop.example/page',
    'https://printer.local/status',
    'https://db.internal/x',
    'ftp://shop.example/file',
    'not an address',
    `https://shop.example/${'x'.repeat(600)}`,
    42,
  ]) {
    expect(pageAddress(bad)).toBe('');
  }
});

test('knows which network addresses are out on the public internet', () => {
  for (const ok of ['93.184.216.34', '8.8.8.8', '2606:4700::1111']) expect(isPublicAddress(ok)).toBe(true);
  for (const no of ['127.0.0.1', '10.1.2.3', '172.16.0.9', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', 'fe80::1', 'fd00::1', '::ffff:10.0.0.1', 'nonsense']) {
    expect(isPublicAddress(no)).toBe(false);
  }
});

test("a page's own lead picture is read from its head, with the page's name", async () => {
  const io = from(() => html('<title>Ignored</title><meta property="og:title" content="Pegasus 41 &amp; more"><meta content="https://static.nike.com/pegasus.jpg?w=1200&amp;q=80" property="og:image">'));
  expect(await findPagePicture('https://www.nike.com/t/pegasus-41', io)).toEqual({
    url: 'https://static.nike.com/pegasus.jpg?w=1200&q=80',
    title: 'Pegasus 41 & more',
    page: 'https://www.nike.com/t/pegasus-41',
  });
  expect(io.fetcher.mock.calls[0][1].headers['user-agent']).toContain('Atlas');
  expect(io.fetcher.mock.calls[0][1].redirect).toBe('manual');
});

test('other common ways a page names its picture work too, and a relative one is completed', async () => {
  const twitter = from(() => html("<meta name='twitter:image' content='/img/shoe.jpg'><title>Trail shoe</title>"));
  expect(await findPagePicture('https://shop.example/p/1', twitter)).toEqual({ url: 'https://shop.example/img/shoe.jpg', title: 'Trail shoe', page: 'https://shop.example/p/1' });
  const secure = from(() => html('<meta property="og:image:secure_url" content="https://cdn.example/a.jpg">'));
  expect((await findPagePicture('https://shop.example/p/2', secure)).url).toBe('https://cdn.example/a.jpg');
});

test('no picture named, a picture over an insecure address, or something that is not a web page: no picture', async () => {
  expect(await findPagePicture('https://shop.example/a', from(() => html('<title>Nothing here</title>')))).toBeNull();
  expect(await findPagePicture('https://shop.example/b', from(() => html('<meta property="og:image" content="http://cdn.example/a.jpg">')))).toBeNull();
  expect(await findPagePicture('https://shop.example/c', from(() => new Response('%PDF', { headers: { 'content-type': 'application/pdf' } })))).toBeNull();
  expect(await findPagePicture('https://shop.example/d', from(() => new Response('blocked', { status: 403 })))).toBeNull();
  expect(
    await findPagePicture(
      'https://shop.example/e',
      from(() => {
        throw new Error('offline');
      }),
    ),
  ).toBeNull();
  expect(await findPagePicture('http://shop.example/f', from(() => html('')))).toBeNull();
});

test('a name that leads to a private network address is never fetched', async () => {
  const inside = from(() => html('<meta property="og:image" content="https://cdn.example/a.jpg">'), vi.fn(async () => [{ address: '93.184.216.34', family: 4 }, { address: '169.254.169.254', family: 4 }]));
  expect(await findPagePicture('https://sneaky.example/x', inside)).toBeNull();
  expect(inside.fetcher).not.toHaveBeenCalled();
  const unknown = from(() => html(''), vi.fn(async () => { throw new Error('ENOTFOUND'); }));
  expect(await findPagePicture('https://nowhere.example/x', unknown)).toBeNull();
});

test('a page that has moved is followed a few steps, each one checked the same way', async () => {
  const moved = from((url) =>
    url === 'https://shop.example/old'
      ? new Response(null, { status: 301, headers: { location: '/new' } })
      : html('<meta property="og:image" content="https://cdn.example/new.jpg">'),
  );
  expect(await findPagePicture('https://shop.example/old', moved)).toEqual({ url: 'https://cdn.example/new.jpg', title: '', page: 'https://shop.example/new' });

  const toPlain = from(() => new Response(null, { status: 302, headers: { location: 'http://shop.example/plain' } }));
  expect(await findPagePicture('https://shop.example/a2', toPlain)).toBeNull();
  const toInside = from(() => new Response(null, { status: 302, headers: { location: 'https://10.0.0.5/admin' } }));
  expect(await findPagePicture('https://shop.example/a3', toInside)).toBeNull();
  const loop = from((url) => new Response(null, { status: 302, headers: { location: `${url}x` } }));
  expect(await findPagePicture('https://shop.example/a4', loop)).toBeNull();
  expect(loop.fetcher.mock.calls.length).toBeLessThanOrEqual(4);
});

test('only the start of a page is read, however long the page is', async () => {
  let sent = 0;
  const endless = new ReadableStream({
    pull(controller) {
      sent += 1;
      controller.enqueue(new TextEncoder().encode(`<p>${'x'.repeat(64 * 1024)}</p>`));
      if (sent > 200) controller.close();
    },
  });
  const io = from(() => new Response(endless, { headers: { 'content-type': 'text/html' } }));
  expect(await findPagePicture('https://shop.example/long', io)).toBeNull();
  expect(sent).toBeLessThan(20);
});

test('the same page is not fetched twice', async () => {
  const io = from(() => html('<meta property="og:image" content="https://cdn.example/a.jpg">'));
  await findPagePicture('https://shop.example/same', io);
  await findPagePicture('https://shop.example/same', io);
  expect(io.fetcher).toHaveBeenCalledTimes(1);
});

test('thumbnails are asked for, and moved to, the widths Wikimedia still serves', async () => {
  const { standardThumb } = await import('./pictures.js');
  expect(standardThumb('https://upload.wikimedia.org/wikipedia/commons/thumb/e/eb/Machu_Picchu.jpg/640px-Machu_Picchu.jpg')).toBe('https://upload.wikimedia.org/wikipedia/commons/thumb/e/eb/Machu_Picchu.jpg/500px-Machu_Picchu.jpg');
  expect(standardThumb('https://upload.wikimedia.org/wikipedia/commons/thumb/e/eb/A.jpg/960px-A.jpg')).toBe('https://upload.wikimedia.org/wikipedia/commons/thumb/e/eb/A.jpg/960px-A.jpg');
  expect(standardThumb('https://upload.wikimedia.org/wikipedia/commons/e/eb/A.jpg')).toBe('https://upload.wikimedia.org/wikipedia/commons/e/eb/A.jpg');
});
