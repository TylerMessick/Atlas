const MAX_CONNECTIONS = 8;
const NAME = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,31}$/;

/**
 * Checks the connections the page sent with a request. Returns them ready for
 * the model call, [] when there are none, or null when anything is off. The
 * model provider, not this server, is what calls each address.
 */
export function cleanConnections(raw) {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > MAX_CONNECTIONS) return null;
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const label = typeof item?.name === 'string' ? item.name.trim() : '';
    if (!NAME.test(label)) return null;
    const name = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (!name || seen.has(name)) return null;
    seen.add(name);

    let url;
    try {
      url = new URL(typeof item.url === 'string' ? item.url.trim() : '');
    } catch {
      return null;
    }
    if (url.protocol !== 'https:' || url.href.length > 300) return null;

    const token = item.token === undefined || item.token === null ? '' : item.token;
    if (typeof token !== 'string' || token.length > 4000) return null;
    const connection = { name, label, url: url.href };
    if (token.trim()) connection.token = token.trim();
    out.push(connection);
  }
  return out;
}
