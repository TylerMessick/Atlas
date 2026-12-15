// Pictures come from Wikipedia: the lead picture of the best-matching article, freely licensed ones only.
// No key is needed. News photos and product shots are not there; that would take a paid image search.
const API = 'https://en.wikipedia.org/w/api.php';
const HOST = 'https://upload.wikimedia.org/';
const MAX_QUERY_CHARS = 80;
const MAX_CACHED = 200;
// Wikimedia asks every client to say who it is.
const AGENT = 'Atlas/1.0 (https://atlas-pied-nu.vercel.app; personal voice assistant)';

const cache = new Map();

export function resetPictureCache() {
  cache.clear();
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
    pithumbsize: '640',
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
        url: best.thumbnail.source,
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
