import { checkPasscode } from './_lib/auth.js';
import { json, readJson, upstreamError } from './_lib/http.js';
import { cleanConnections } from './_lib/connections.js';
import { BRAIN_MODEL, MAX_REPLY_TOKENS, MAX_REPLY_TOKENS_WITH_TOOLS, MCP_BETA, buildSystemPrompt, cleanMessages } from './_lib/prompt.js';
import { createSseTextParser } from './_lib/sse.js';

/** POST {messages, connections?} -> the reply as a plain text stream, one piece per model delta. */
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

    const headers = { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' };
    const payload = {
      model: BRAIN_MODEL,
      max_tokens: MAX_REPLY_TOKENS,
      system: buildSystemPrompt(connections),
      messages,
      stream: true,
    };
    if (connections.length > 0) {
      // The model provider connects to each MCP server itself and runs the tool calls inside this one request.
      headers['anthropic-beta'] = MCP_BETA;
      payload.max_tokens = MAX_REPLY_TOKENS_WITH_TOOLS;
      payload.mcp_servers = connections.map((c) => ({
        type: 'url',
        name: c.name,
        url: c.url,
        ...(c.token ? { authorization_token: c.token } : {}),
      }));
      payload.tools = connections.map((c) => ({ type: 'mcp_toolset', mcp_server_name: c.name }));
    }

    const upstream = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: request.signal,
    });
    if (!upstream.ok || !upstream.body) return upstreamError(upstream, 'Claude');

    const reader = upstream.body.getReader();
    const parser = createSseTextParser();
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();
    const text = new ReadableStream({
      async pull(controller) {
        try {
          // Keep reading until there is text to hand over: a pull that
          // enqueues nothing is not called again and the reply would stall.
          for (;;) {
            const { done, value } = await reader.read();
            if (done) {
              controller.close();
              return;
            }
            const pieces = parser.feed(decoder.decode(value, { stream: true }));
            if (pieces.length > 0) {
              for (const piece of pieces) controller.enqueue(encoder.encode(piece));
              return;
            }
          }
        } catch (error) {
          controller.error(error);
        }
      },
      cancel() {
        return reader.cancel();
      },
    });

    return new Response(text, {
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
        'x-accel-buffering': 'no',
      },
    });
  },
};
