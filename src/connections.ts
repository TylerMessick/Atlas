/** A service Atlas can reach while it answers, through that service's MCP server. */
export interface Connection {
  name: string;
  url: string;
  token?: string;
}

export const MAX_CONNECTIONS = 8;
/** Names offered as one-tap starting points. Each still needs its server address. */
export const SUGGESTED = ['Strava', 'Spotify', 'Google Drive', 'Google Calendar', 'Apple Health'];

const STORAGE_KEY = 'atlas.connections';
const NAME = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,31}$/;

export function addConnection(
  list: Connection[],
  input: { name: string; url: string; token?: string },
): { list: Connection[] } | { error: string } {
  const name = input.name.trim();
  if (!name) return { error: 'Give it a name.' };
  if (!NAME.test(name)) return { error: 'Use letters, numbers, spaces and dashes in the name.' };
  const existing = list.find((c) => c.name.toLowerCase() === name.toLowerCase());
  if (existing) return { error: `${existing.name} is already connected.` };
  if (list.length >= MAX_CONNECTIONS) return { error: 'Eight connections is the limit. Remove one first.' };
  let url: URL | null = null;
  try {
    url = new URL(input.url.trim());
  } catch {
    url = null;
  }
  if (!url || url.protocol !== 'https:') return { error: 'The address has to start with https://' };
  const token = input.token?.trim();
  if (token && token.length > 4000) return { error: 'That token is too long.' };
  const connection: Connection = { name, url: input.url.trim() };
  if (token) connection.token = token;
  return { list: [...list, connection] };
}

export function removeConnection(list: Connection[], name: string): Connection[] {
  return list.filter((c) => c.name !== name);
}

export function loadConnections(): Connection[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    let list: Connection[] = [];
    for (const item of Array.isArray(saved) ? saved : []) {
      const added = addConnection(list, { name: String(item?.name ?? ''), url: String(item?.url ?? ''), token: item?.token ? String(item.token) : undefined });
      if ('list' in added) list = added.list;
    }
    return list;
  } catch {
    return [];
  }
}

export function saveConnections(list: Connection[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Storage refused: the connections last for this page load only.
  }
}
