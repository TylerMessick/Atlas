import { checkPasscode } from './_lib/auth.js';
import { json } from './_lib/http.js';
import { findPagePicture, findPicture, pageAddress, pictureQuery } from './_lib/pictures.js';

/**
 * One picture for a picture card.
 *   GET ?q=name     -> {url, title, page, width, height}: by name, from Wikipedia
 *   GET ?page=https -> {url, title, page}: the picture that web page names as its own
 */
export default {
  async fetch(request) {
    const denied = checkPasscode(request);
    if (denied) return denied;
    if (request.method !== 'GET') return json(405, { error: 'Use GET' });
    const params = new URL(request.url).searchParams;
    let found;
    if (params.has('page')) {
      const page = pageAddress(params.get('page') ?? '');
      if (!page) return json(400, { error: 'Not a page address' });
      found = await findPagePicture(page);
    } else {
      const query = pictureQuery(params.get('q') ?? '');
      if (!query) return json(400, { error: 'Nothing to look up' });
      found = await findPicture(query);
    }
    if (!found) return json(404, { error: 'No picture found' });
    // The picture for a name or a page rarely changes, so his browser may keep the answer for a day.
    return new Response(JSON.stringify(found), {
      headers: { 'content-type': 'application/json', 'cache-control': 'private, max-age=86400' },
    });
  },
};
