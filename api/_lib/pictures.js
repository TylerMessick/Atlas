// Pictures come from two places, neither of which needs a key:
//   by name    the lead picture of the best-matching Wikipedia article, freely licensed ones only
//   by page    the picture a web page names as its own (the one link previews show), for products,
//              news and anything else an encyclopedia does not hold. The brain finds the page by searching.
import { lookup as dnsLookup } from 'node:dns/promises';

const API = 'https://en.wikipedia.org/w/api.php';
const HOST = 'https://upload.wikimedia.org/';
const MAX_QUERY_CHARS = 80;
const THUMB_WIDTH = 960;
// The thumbnail widths Wikimedia serves (https://phabricator.wikimedia.org/T414805).
const STANDARD_WIDTHS = [20, 40, 60, 120, 250, 330, 500, 960, 1280, 1920, 3840];

/** A thumbnail address moved onto the largest standard width that is not wider than the one asked for. */
export function standardThumb(url) {
  return url.replace(/\/(\d+)px-([^/]+)$/, (whole, width, name) => {
    const asked = Number(width);
    if (STANDARD_WIDTHS.includes(asked)) return whole;
    const step = [...STANDARD_WIDTHS].reverse().find((w) => w <= asked) ?? STANDARD_WIDTHS[0];
    return `/${step}px-${name}`;
  });
}
const MAX_CACHED = 200;
// Wikimedia asks every client to say who it is.
const AGENT = 'Atlas/1.0 (https://atlas-pied-nu.vercel.app; personal voice assistant)';

const cache = new Map();
const pageCache = new Map();

export function resetPictureCache() {
  cache.clear();
  pageCache.clear();
}

/** What to look up, tidied; '' when there is nothing usable. */
export function pictureQuery(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY_CHARS);
}

/** The best freely licensed picture for a name, or null. Never throws: no picture is an ordinary answer. */
export async function findPicture(query, fetcher = fetch) {
  const key = query.toLowerCase();
  if (cache.has(key)) return cache.get(key);
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    redirects: '1',
    generator: 'search',
    gsrsearch: query,
    gsrnamespace: '0',
    gsrlimit: '4',
    prop: 'pageimages|info',
    piprop: 'thumbnail',
    // Wikimedia now serves only standard thumbnail widths; any other width is turned away with 429 most of the time,
    // which is why pictures stopped showing. 960 is one of the standard steps.
    pithumbsize: String(THUMB_WIDTH),
    pilicense: 'free',
    inprop: 'url',
  });
  let pages;
  try {
    const response = await fetcher(`${API}?${params}`, { headers: { 'user-agent': AGENT, accept: 'application/json' } });
    if (!response.ok) return null;
    pages = (await response.json())?.query?.pages;
  } catch {
    return null;
  }
  const list = (Array.isArray(pages) ? pages : Object.values(pages ?? {}))
    .filter((page) => typeof page?.thumbnail?.source === 'string' && page.thumbnail.source.startsWith(HOST))
    .sort((a, b) => (Number(a.index) || 0) - (Number(b.index) || 0));
  const best = list[0];
  const found = best
    ? {
        url: standardThumb(best.thumbnail.source),
        title: String(best.title ?? query),
        page: typeof best.fullurl === 'string' && best.fullurl.startsWith('https://en.wikipedia.org/') ? best.fullurl : '',
        width: Number(best.thumbnail.width) || 0,
        height: Number(best.thumbnail.height) || 0,
      }
    : null;
  if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value);
  cache.set(key, found);
  return found;
}

const MAX_PAGE_CHARS = 500;
// A page names its picture in its head; there is no need to read further than this.
const MAX_HEAD_BYTES = 400 * 1024;
const MAX_HOPS = 3;
const PAGE_WAIT_MS = 5000;

/**
 * A page address as given, tidied, or '' when it is not an ordinary secure web
 * address. The address comes from the brain, which took it from search results,
 * so it is treated as untrusted: no plain http, no ports, no sign-in details,
 * no bare network addresses and no names that only mean something on a private network.
 */
export function pageAddress(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_PAGE_CHARS) return '';
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    return '';
  }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return '';
  const host = url.hostname.toLowerCase();
  if (!host.includes('.') || host.startsWith('[') || /^[\d.]+$/.test(host)) return '';
  if (/\.(local|localhost|internal|intranet|lan|home|corp|test|invalid|example\.invalid)$/.test(host)) return '';
  url.hash = '';
  return url.href;
}

/** Whether a network address is out on the public internet, as opposed to this machine or a private network. */
export function isPublicAddress(address) {
  if (typeof address !== 'string') return false;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return isPublicAddress(mapped[1]);
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(address);
  if (v4) {
    const [a, b, c, d] = v4.slice(1).map(Number);
    if ([a, b, c, d].some((part) => part > 255)) return false;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && (b === 168 || (b === 0 && c === 0))) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    return true;
  }
  // IPv6: ordinary global addresses only.
  return /^[23][0-9a-f]{3}:/i.test(address);
}

async function reachesOnlyPublic(address, lookup) {
  try {
    const found = await lookup(new URL(address).hostname, { all: true });
    const list = Array.isArray(found) ? found : [found];
    return list.length > 0 && list.every((entry) => isPublicAddress(entry?.address));
  } catch {
    return false;
  }
}

async function readStart(response) {
  if (!response.body) return (await response.text()).slice(0, MAX_HEAD_BYTES);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  try {
    while (bytes < MAX_HEAD_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  return text;
}

const ENTITIES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
const plain = (text) =>
  String(text)
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code) => {
      if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? whole;
      const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(point) && point > 0 && point < 0x10ffff ? String.fromCodePoint(point) : whole;
    })
    .replace(/\s+/g, ' ')
    .trim();

const PICTURE_NAMES = ['og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src'];

/** The picture and name a page gives for itself in its head, or null. */
function pictureIn(html, page) {
  const named = new Map();
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = {};
    for (const [, key, , double, single, bare] of tag.matchAll(/([a-z][\w:-]*)\s*=\s*(?:(")([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
      attrs[key.toLowerCase()] = double ?? single ?? bare ?? '';
    }
    const name = (attrs.property ?? attrs.name ?? '').toLowerCase();
    if (name && attrs.content && !named.has(name)) named.set(name, attrs.content);
  }
  const given = PICTURE_NAMES.map((name) => named.get(name)).find(Boolean);
  if (!given) return null;
  let url;
  try {
    url = new URL(plain(given), page);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const title = plain(named.get('og:title') ?? named.get('twitter:title') ?? /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ?? '').slice(0, 120);
  return { url: url.href, title, page };
}

/**
 * The picture a web page names as its own, or null. Never throws. Every
 * address on the way, including each place the page has moved to, must be an
 * ordinary secure address that leads out to the public internet; only the start
 * of the page is read; and Atlas says who it is, so a site that does not want
 * to be read this way can refuse, in which case there is simply no picture.
 */
export async function findPagePicture(raw, { fetcher = fetch, lookup = dnsLookup } = {}) {
  let address = pageAddress(raw);
  if (!address) return null;
  if (pageCache.has(address)) return pageCache.get(address);
  const asked = address;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), PAGE_WAIT_MS);
  let found = null;
  try {
    for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
      if (!(await reachesOnlyPublic(address, lookup))) break;
      const response = await fetcher(address, { redirect: 'manual', signal: stop.signal, headers: { 'user-agent': AGENT, accept: 'text/html,application/xhtml+xml' } });
      if (response.status >= 300 && response.status < 400) {
        const next = pageAddress(new URL(response.headers.get('location') ?? '', address).href);
        if (!next) break;
        address = next;
        continue;
      }
      if (response.ok && /text\/html|application\/xhtml/i.test(response.headers.get('content-type') ?? '')) {
        found = pictureIn(await readStart(response), address);
      }
      break;
    }
  } catch {
    found = null;
  } finally {
    clearTimeout(timer);
  }
  // Only a picture is remembered: a refusal or a slow page may be different next time.
  if (found) {
    if (pageCache.size >= MAX_CACHED) pageCache.delete(pageCache.keys().next().value);
    pageCache.set(asked, found);
  }
  return found;
}
