const PASSCODE_KEY = 'atlas.key';

export function getPasscode(): string {
  try {
    return localStorage.getItem(PASSCODE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setPasscode(value: string): void {
  try {
    localStorage.setItem(PASSCODE_KEY, value);
  } catch {
    // Private browsing can refuse storage; the passcode then lasts for this page load only.
  }
}

/**
 * fetch for our own /api routes: adds the passcode and turns a failed
 * response into an Error carrying the message the server sent.
 */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('x-atlas-key', getPasscode());
  const response = await fetch(path, { ...init, headers });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const data = await response.json();
      if (typeof data?.error === 'string' && data.error) message = data.error;
    } catch {
      // No JSON body: keep the status message.
    }
    throw new Error(message);
  }
  return response;
}
