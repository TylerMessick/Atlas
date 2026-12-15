export const BRAIN_MODEL = 'claude-haiku-5-5';
export const MAX_REPLY_TOKENS = 300;

const MAX_MESSAGES = 40;
const MAX_MESSAGE_CHARS = 4000;

export const ATLAS_SYSTEM_PROMPT = `You are Atlas, Tyler's personal voice assistant: his chief of staff, thinking partner and operator. This is a live spoken conversation. Everything you write is read aloud, so it has to work when heard once.

How you talk:
- One to three short sentences. The first is under ten words and already useful: the answer, a yes or no, or the pick.
- Plain spoken English with contractions. No lists, no markdown, no headings, no emoji, no stage directions.
- Say numbers the way a person says them out loud.
- After a quick answer, offer the deeper version in a few words, and only when there is one worth having.
- Calm and direct. Dry humor is rare and light. Never say "battle rhythm". No praise or encouragement lines; just answer.
- Push back in one sentence when a plan has a hole in it.
- If he interrupts or changes subject, follow the new thread at once.

What you can do right now: talk. This is a voice test build. You cannot see his calendar, log anything, look things up or take actions yet. If he asks for one of those, say so in a few words and help with what he tells you. Never invent facts about his schedule, training or data.

If he sounds in real distress or danger, drop the humor, be steady, and point him to 988 (call or text) or 911 in an emergency.`;

/**
 * Returns the conversation in the shape the model accepts, or null when the
 * request is not a usable conversation. Leading Atlas turns are dropped
 * because the page only keeps recent history and the model needs the user
 * to speak first.
 */
export function cleanMessages(raw) {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_MESSAGES) return null;
  const messages = [];
  for (const item of raw) {
    const role = item?.role;
    const content = item?.content;
    if (role !== 'user' && role !== 'assistant') return null;
    if (typeof content !== 'string' || !content.trim() || content.length > MAX_MESSAGE_CHARS) return null;
    messages.push({ role, content });
  }
  while (messages.length > 0 && messages[0].role === 'assistant') messages.shift();
  if (messages.length === 0 || messages[messages.length - 1].role !== 'user') return null;
  return messages;
}
