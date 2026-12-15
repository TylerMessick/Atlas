import { checkPasscode } from './_lib/auth.js';
import { json, readJson } from './_lib/http.js';
import { queueLog } from './_lib/library.js';

const MAX_LOG_CHARS = 500;

/**
 * POST {text} -> queues one thing for his fitness sheet. A scheduled Claude
 * task writes queued entries into the sheet; this server never touches Google.
 */
export default {
  async fetch(request) {
    const denied = checkPasscode(request);
    if (denied) return denied;
    if (request.method !== 'POST') return json(405, { error: 'Use POST' });
    const body = await readJson(request);
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!text || text.length > MAX_LOG_CHARS) return json(400, { error: 'Nothing to log, or it is too long' });
    const queued = await queueLog(text);
    return queued.ok ? json(200, { queued: true }) : json(queued.status, { error: queued.error });
  },
};
