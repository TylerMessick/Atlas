export function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

/**
 * Turns a provider's failed response into our own JSON error, keeping the
 * provider's status and message so the page can show what actually went wrong
 * (bad key, quota, voice not allowed) instead of a generic failure.
 */
export async function upstreamError(response, label) {
  const raw = await response.text().catch(() => '');
  let message = raw.slice(0, 300);
  try {
    const parsed = JSON.parse(raw);
    const detail = parsed.detail;
    message =
      parsed.error?.message ??
      (typeof parsed.error === 'string' ? parsed.error : undefined) ??
      detail?.message ??
      (typeof detail === 'string' ? detail : undefined) ??
      parsed.message ??
      message;
  } catch {
    // Not JSON: keep the raw text.
  }
  const status = response.status >= 400 && response.status <= 599 ? response.status : 502;
  return json(status, { error: `${label}: ${message || `request failed (${response.status})`}` });
}

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}
