import { expect, test } from 'vitest';
import { checkPasscode } from './auth.js';

const request = (key) =>
  new Request('https://atlas.test/api/brain', {
    method: 'POST',
    headers: key === undefined ? {} : { 'x-atlas-key': key },
  });

test('refuses with 500 and a plain message when no passcode is configured', async () => {
  const res = checkPasscode(request('anything'), {});
  expect(res.status).toBe(500);
  expect(await res.json()).toEqual({ error: 'ATLAS_PASSCODE is not set' });
});

test('refuses with 401 when the header is missing', () => {
  expect(checkPasscode(request(undefined), { ATLAS_PASSCODE: 'secret-pass' }).status).toBe(401);
});

test('refuses with 401 when the passcode is wrong', () => {
  expect(checkPasscode(request('nope'), { ATLAS_PASSCODE: 'secret-pass' }).status).toBe(401);
});

test('refuses a passcode that is only a prefix of the real one', () => {
  expect(checkPasscode(request('secret'), { ATLAS_PASSCODE: 'secret-pass' }).status).toBe(401);
});

test('allows the right passcode', () => {
  expect(checkPasscode(request('secret-pass'), { ATLAS_PASSCODE: 'secret-pass' })).toBeNull();
});
