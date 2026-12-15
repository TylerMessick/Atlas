import { checkPasscode } from './_lib/auth.js';
import { json } from './_lib/http.js';
import { findPicture, pictureQuery } from './_lib/pictures.js';

/** GET ?q=name -> {url, title, page, width, height}: one picture for a picture card, from Wikipedia. */
export default {
  async fetch(request) {
    const denied = checkPasscode(request);
    if (denied) return denied;
    if (request.method !== 'GET') return json(405, { error: 'Use GET' });
    const query = pictureQuery(new URL(request.url).searchParams.get('q') ?? '');
    if (!query) return json(400, { error: 'Nothing to look up' });
    const found = await findPicture(query);
    if (!found) return json(404, { error: 'No picture found' });
    // The picture for a name rarely changes, so his browser may keep the answer for a day.
    return new Response(JSON.stringify(found), {
      headers: { 'content-type': 'application/json', 'cache-control': 'private, max-age=86400' },
    });
  },
};
