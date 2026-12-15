import { checkPasscode } from './_lib/auth.js';
import { cleanConnections } from './_lib/connections.js';
import { json, readJson, upstreamError } from './_lib/http.js';
import { libraryKey, loadLibrary } from './_lib/library.js';
import { formatMemory, loadMemory } from './_lib/memory.js';
import { BRAIN_MODEL, DEEP_MODEL, MCP_BETA, WEB_SEARCH_TOOL, buildSystemPrompt, cleanMessages, cleanScreen, effortFor, replyTokens, todayLine } from './_lib/prompt.js';
import { keeping } from './_lib/remember.js';
import { routed, wantsDepth } from './_lib/route.js';
import { spotifyConfigured } from './_lib/spotify.js';
import { createSseTextParser } from './_lib/sse.js';

/** One streamed call to the model: the quick one by default, the stronger one for the 'deep' tier. */
function ask(key, tier, messages, connections, library, can, more, signal) {
  const tools = can.web ? [WEB_SEARCH_TOOL] : [];
  const headers = { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' };
  const payload = {
    model: tier === 'deep' ? DEEP_MODEL : BRAIN_MODEL,
    max_tokens: replyTokens(tier, connections.length > 0),
    output_config: { effort: effortFor(tier) },
    system: buildSystemPrompt(connections, tier, library, can, more),
    messages,
    stream: true,
  };
  if (connections.length > 0) {
    // The model provider connects to each MCP server itself and runs the tool calls inside this one request.
    headers['anthropic-beta'] = MCP_BETA;
    payload.mcp_servers = connections.map((c) => ({
      type: 'url',
      name: c.name,
      url: c.url,
      ...(c.token ? { authorization_token: c.token } : {}),
    }));
    tools.push(...connections.map((c) => ({ type: 'mcp_toolset', mcp_server_name: c.name })));
  }
  if (tools.length > 0) payload.tools = tools;
  return fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers, body: JSON.stringify(payload), signal });
}

/** The reply text of a streamed model response, piece by piece. `seen` collects how it was built and why it stopped. */
async function* textPieces(response, seen) {
  const reader = response.body.getReader();
  const parser = createSseTextParser(seen);
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      yield* parser.feed(decoder.decode(value, { stream: true }));
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

/**
 * Passes a reply through; if it ends, or breaks, before a single word, asks
 * once more with `again` and passes that through instead. The model sometimes
 * comes back with nothing but tool activity, and to him that is Atlas going
 * blank. A reply that breaks after it has started is left to fail in the open:
 * half an answer followed by a different one would be worse.
 */
async function* orAgain(pieces, again, mark) {
  let said = false;
  try {
    for await (const piece of pieces) {
      if (piece.trim()) said = true;
      yield piece;
    }
  } catch (error) {
    if (said) throw error;
    mark.error = String(error?.message ?? error).slice(0, 120);
  }
  if (said || mark.retried) return;
  mark.retried = true;
  yield* again();
}

/**
 * Passes the reply through and, when it ends, leaves one line in the server log
 * about how the turn went: which model, how much text, whether it opened with a
 * tag. Never what was said. It is there so a turn that comes back empty can be explained.
 */
async function* noted(pieces, note) {
  let chars = 0;
  let opening = '';
  try {
    for await (const piece of pieces) {
      chars += piece.length;
      if (opening.length < 16) opening += piece;
      yield piece;
    }
  } finally {
    console.log(JSON.stringify({ brain: { ...note(), chars, opensWithTag: opening.trimStart().startsWith('<') } }));
  }
}

function toStream(pieces) {
  const encoder = new TextEncoder();
  return new ReadableStream({
    async pull(controller) {
      try {
        const { done, value } = await pieces.next();
        if (done) controller.close();
        else controller.enqueue(encoder.encode(value));
      } catch (error) {
        controller.error(error);
      }
    },
    cancel() {
      return pieces.return?.();
    },
  });
}

/**
 * POST {messages, connections?, zone?, screen?, since?} -> the reply as a plain
 * text stream. The quick model answers unless he asks for depth or it hands the
 * turn over. `zone` is his time zone, `screen` describes what is kept on his
 * board, and `since` is when this visit began, so memory brings back only what
 * came before it.
 */
export default {
  async fetch(request) {
    const denied = checkPasscode(request);
    if (denied) return denied;
    if (request.method !== 'POST') return json(405, { error: 'Use POST' });
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) return json(500, { error: 'ANTHROPIC_API_KEY is not set' });

    const body = await readJson(request);
    const messages = cleanMessages(body?.messages);
    if (!messages) return json(400, { error: 'Conversation is not valid' });
    const connections = cleanConnections(body?.connections);
    if (!connections) return json(400, { error: 'Connections are not valid' });

    const tier = wantsDepth(messages[messages.length - 1].content) ? 'deep' : 'quick';
    // Logging and memory need the same store key as the records, so offer them only when that key is set.
    const stored = Boolean(libraryKey());
    const can = { log: stored, memory: stored, music: spotifyConfigured(), web: process.env.ATLAS_WEB_SEARCH !== 'off' };
    const question = messages[messages.length - 1].content;
    const [library, memory] = await Promise.all([loadLibrary(), stored ? loadMemory({ since: new Date().toISOString(), question, said: messages.filter((m) => m.role === 'user').map((m) => m.content) }) : null]);
    const more = { today: todayLine(new Date(), body?.zone), screen: cleanScreen(body?.screen), memory: memory ? formatMemory(memory, body?.zone) : '' };
    const upstream = await ask(key, tier, messages, connections, library, can, more, request.signal);
    if (!upstream.ok || !upstream.body) {
      console.error(JSON.stringify({ brain: { tier, status: upstream.status } }));
      return upstreamError(upstream, 'Claude');
    }
    let handedOver = false;
    // How the first attempt was built, and whether a second was needed: for the one-line note in the server log.
    const seen = {};
    const mark = {};
    const again = (level) =>
      async function* secondTry() {
        // No web search and no connections this time: whatever the tools did, the answer has to be words.
        const plain = await ask(key, level, messages, [], library, { ...can, web: false }, { ...more, again: true }, request.signal);
        if (!plain.ok || !plain.body) throw new Error('No answer could be reached');
        yield* textPieces(plain, (mark.second = {}));
      };

    const first = orAgain(textPieces(upstream, seen), again(tier), mark);
    const pieces =
      tier === 'deep'
        ? first
        : routed(first, async function* deeper() {
            handedOver = true;
            const stronger = await ask(key, 'deep', messages, connections, library, can, more, request.signal);
            if (!stronger.ok || !stronger.body) {
              console.error(JSON.stringify({ brain: { tier: 'deep', status: stronger.status, handedOver } }));
              throw new Error('The deeper answer could not be reached');
            }
            yield* orAgain(textPieces(stronger, (mark.deep = {})), again('deep'), mark);
          });

    // His notes are saved here, as the reply ends, rather than by the page, so nothing he asked to keep depends on the tab staying open.
    const memo = {};
    const kept = keeping(pieces, question, can.memory, (done) => Object.assign(memo, done));
    const logged = noted(kept, () => ({ tier, status: upstream.status, handedOver, ...seen, ...mark, ...(Object.keys(memo).length ? { memory: memo } : {}) }));
    return new Response(toStream(logged), {
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
        'x-accel-buffering': 'no',
      },
    });
  },
};
