import { createHash, timingSafeEqual } from 'node:crypto';
import { json } from './http.js';

const digest = (value) => createHash('sha256').update(value).digest();

/**
 * Every function calls this first. Returns null when the caller sent the
 * right passcode, otherwise the Response to send back. With no passcode
 * configured the app stays locked rather than open.
 */
export function checkPasscode(request, env = process.env) {
  const expected = env.ATLAS_PASSCODE;
  if (!expected) return json(500, { error: 'ATLAS_PASSCODE is not set' });
  const given = request.headers.get('x-atlas-key') ?? '';
  // Hashing first gives equal-length buffers, so the compare leaks no length.
  if (!timingSafeEqual(digest(given), digest(expected))) {
    return json(401, { error: 'Wrong passcode' });
  }
  return null;
}
