import { expect, test } from 'vitest';
import type { Msg } from './brain';
import { createConversation, type ConversationDeps, type Turn } from './conversation';

const tick = () => new Promise((r) => setTimeout(r, 0));

/**
 * A conversation wired to a brain and a voice we drive by hand, with a clock
 * we move ourselves so latency numbers are exact.
 */
function harness(extra: Partial<ConversationDeps> = {}) {
  let clock = 1000;
  const events: string[] = [];
  const turns: Turn[] = [];
  const errors: string[] = [];
  const sent: Msg[][] = [];
  const replies: Array<{ say(text: string): void; finish(): void; fail(e: Error): void; signal: AbortSignal }> = [];
  const audio: Array<{ text: string; arrive(): void; fail(e: Error): void }> = [];
  const clips: Array<{ text: string; end(): void }> = [];

  const convo = createConversation({
    streamReply(messages, onDelta, signal) {
      sent.push(messages.map((m) => ({ ...m })));
      return new Promise<string>((resolve, reject) => {
        let full = '';
        replies.push({
          say(text) {
            full += text;
            onDelta(text);
          },
          finish: () => resolve(full),
          fail: reject,
          signal,
        });
        signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      });
    },
    fetchAudio(text) {
      return new Promise<Blob>((resolve, reject) => {
        audio.push({ text, arrive: () => resolve(new Blob([text])), fail: reject });
      });
    },
    play(blob, signal) {
      return new Promise<void>((resolve) => {
        void blob.text().then((text) => {
          events.push(`play:${text}`);
          clips.push({ text, end: resolve });
          signal.addEventListener('abort', () => {
            events.push(`cut:${text}`);
            resolve();
          });
        });
      });
    },
    now: () => clock,
    onState: (state) => events.push(`state:${state}`),
    onTurn: (turn) => turns.push(turn),
    onError: (message) => errors.push(message),
    onSentence: (sentence) => events.push(`sentence:${sentence}`),
    ...extra,
  });

  const states = () => events.filter((e) => e.startsWith('state:')).map((e) => e.slice(6));
  return { convo, events, states, turns, errors, sent, replies, audio, clips, advance: (ms: number) => (clock += ms) };
}

/** Runs one whole turn that is already speaking its only sentence. */
async function speakingTurn(h: ReturnType<typeof harness>, user = 'Plan my night') {
  void h.convo.handleCommitted(user);
  await tick();
  h.replies.at(-1)!.say('Start with the reading for tomorrow. ');
  h.audio.at(-1)!.arrive();
  await tick();
}

test('reports a finished turn with exact latency numbers', async () => {
  const h = harness();
  void h.convo.handleCommitted('Plan my night');
  await tick();
  h.advance(300);
  h.replies[0].say('Start with the reading for tomorrow. ');
  h.advance(450);
  h.audio[0].arrive();
  await tick();
  h.replies[0].finish();
  await tick();
  h.clips[0].end();
  await tick();

  expect(h.turns).toEqual([
    {
      user: 'Plan my night',
      reply: 'Start with the reading for tomorrow.',
      firstTokenMs: 300,
      firstAudioMs: 750,
      interrupted: false,
    },
  ]);
  expect(h.states()).toEqual(['thinking', 'speaking', 'listening']);
});

test('reports latency in whole milliseconds', async () => {
  const h = harness();
  void h.convo.handleCommitted('Plan my night');
  await tick();
  h.advance(300.4);
  h.replies[0].say('Start with the reading for tomorrow. ');
  h.advance(450.3);
  h.audio[0].arrive();
  await tick();
  h.replies[0].finish();
  h.clips[0].end();
  await tick();
  expect(h.turns[0].firstTokenMs).toBe(300);
  expect(h.turns[0].firstAudioMs).toBe(751);
});

test('counts the pause the ears waited before the commit, so timings run from when he stopped talking', async () => {
  const h = harness({ heardDelayMs: 600 });
  void h.convo.handleCommitted('Plan my night');
  await tick();
  h.advance(300);
  h.replies[0].say('Start with the reading for tomorrow. ');
  h.advance(450);
  h.audio[0].arrive();
  await tick();
  h.replies[0].finish();
  h.clips[0].end();
  await tick();
  expect(h.turns[0].firstTokenMs).toBe(900);
  expect(h.turns[0].firstAudioMs).toBe(1350);
});

test('speaks the reply, hands the graphic to the screen and never reads it aloud', async () => {
  const visuals: string[] = [];
  const h = harness({ onVisual: (json) => visuals.push(json) });
  void h.convo.handleCommitted('Plan my night');
  await tick();
  h.replies[0].say('Reading first. <visual>{"type":"clear"}</visual>');
  h.replies[0].finish();
  await tick();
  expect(h.audio.map((a) => a.text)).toEqual(['Reading first.']);
  expect(visuals).toEqual(['{"type":"clear"}']);
  h.audio[0].arrive();
  await tick();
  h.clips[0].end();
  await tick();
  expect(h.turns[0].reply).toBe('Reading first.');
});

test('hands a log request to the page and keeps it out of the speech', async () => {
  const logs: string[] = [];
  const h = harness({ onLog: (json) => logs.push(json) });
  void h.convo.handleCommitted('Log bench one eighty five for five');
  await tick();
  h.replies[0].say('Logged. <log>{"text":"Bench 185 x 5"}</log>');
  h.replies[0].finish();
  await tick();
  expect(h.audio.map((a) => a.text)).toEqual(['Logged.']);
  expect(logs).toEqual(['{"text":"Bench 185 x 5"}']);
});

test('a typed turn is answered in text only: nothing is spoken and the turn is marked silent', async () => {
  const h = harness();
  void h.convo.handleCommitted('What is due first?', { silent: true });
  await tick();
  h.replies[0].say('The reading. It is due first and it is the shortest.');
  h.replies[0].finish();
  await tick();
  expect(h.audio).toHaveLength(0);
  expect(h.turns).toEqual([
    {
      user: 'What is due first?',
      reply: 'The reading. It is due first and it is the shortest.',
      firstTokenMs: 0,
      firstAudioMs: null,
      interrupted: false,
      silent: true,
    },
  ]);
  expect(h.states()).toEqual(['thinking', 'listening']);
});

test('keeps the graphic in the history the brain sees on the next turn', async () => {
  const h = harness();
  void h.convo.handleCommitted('Plan my night');
  await tick();
  h.replies[0].say('Reading first. <visual>{"type":"clear"}</visual>');
  h.replies[0].finish();
  await tick();
  h.audio[0].arrive();
  await tick();
  h.clips[0].end();
  await tick();
  void h.convo.handleCommitted('And then?');
  await tick();
  expect(h.sent[1][1]).toEqual({ role: 'assistant', content: 'Reading first.\n<visual>{"type":"clear"}</visual>' });
});

test('sends what he said to the brain as the user turn', async () => {
  const h = harness();
  void h.convo.handleCommitted('  Plan my night  ');
  await tick();
  expect(h.sent[0]).toEqual([{ role: 'user', content: 'Plan my night' }]);
});

test('speaks every sentence in order and only goes back to listening after the last clip', async () => {
  const h = harness();
  void h.convo.handleCommitted('Plan my night');
  await tick();
  h.replies[0].say('Start with the reading for tomorrow. Then do the problem set after dinner. ');
  h.replies[0].finish();
  h.audio[0].arrive();
  h.audio[1].arrive();
  await tick();
  h.clips[0].end();
  await tick();
  expect(h.states()).toEqual(['thinking', 'speaking']);
  h.clips[1].end();
  await tick();
  expect(h.events.filter((e) => e.startsWith('play:'))).toEqual([
    'play:Start with the reading for tomorrow.',
    'play:Then do the problem set after dinner.',
  ]);
  expect(h.states()).toEqual(['thinking', 'speaking', 'listening']);
});

test('announces each sentence as it is handed to the voice', async () => {
  const h = harness();
  void h.convo.handleCommitted('Plan my night');
  await tick();
  h.replies[0].say('Start with the reading for tomorrow. Then do the problem set after dinner. ');
  expect(h.events.filter((e) => e.startsWith('sentence:'))).toEqual([
    'sentence:Start with the reading for tomorrow.',
    'sentence:Then do the problem set after dinner.',
  ]);
});

test('a one-word partial while Atlas is speaking does not interrupt', async () => {
  const h = harness();
  await speakingTurn(h);
  h.convo.handlePartial('Okay');
  await tick();
  expect(h.events.some((e) => e.startsWith('cut:'))).toBe(false);
  expect(h.replies[0].signal.aborted).toBe(false);
  expect(h.turns).toEqual([]);
});

test('a two-word partial cuts the audio, stops the reply and marks the turn interrupted', async () => {
  const h = harness();
  await speakingTurn(h);
  h.convo.handlePartial('wait no');
  await tick();
  expect(h.events).toContain('cut:Start with the reading for tomorrow.');
  expect(h.replies[0].signal.aborted).toBe(true);
  expect(h.turns).toHaveLength(1);
  expect(h.turns[0].interrupted).toBe(true);
  expect(h.states().at(-1)).toBe('listening');
});

test('a partial with nothing in flight changes nothing', () => {
  const h = harness();
  h.convo.handlePartial('wait no stop');
  expect(h.events).toEqual([]);
});

test('a new utterance during a reply aborts the old reply and both turns are reported in order', async () => {
  const h = harness();
  await speakingTurn(h, 'Plan my night');
  void h.convo.handleCommitted('Actually plan tomorrow');
  await tick();
  expect(h.replies[0].signal.aborted).toBe(true);
  expect(h.events).toContain('cut:Start with the reading for tomorrow.');

  // The second reply has words of its own; a reply with none would be met with the stand-in line instead.
  h.replies[1].say('Tomorrow then. ');
  h.replies[1].finish();
  await tick();
  h.audio.at(-1)!.arrive();
  await tick();
  h.clips.at(-1)!.end();
  await tick();
  expect(h.turns.map((t) => [t.user, t.interrupted])).toEqual([
    ['Plan my night', true],
    ['Actually plan tomorrow', false],
  ]);
  expect(h.sent[1]).toEqual([
    { role: 'user', content: 'Plan my night' },
    { role: 'assistant', content: 'Start with the reading for tomorrow.' },
    { role: 'user', content: 'Actually plan tomorrow' },
  ]);
});

test('ignores an utterance that is only whitespace', async () => {
  const h = harness();
  await h.convo.handleCommitted('   ');
  expect(h.sent).toEqual([]);
  expect(h.events).toEqual([]);
});

test('shows the brain error and returns to listening', async () => {
  const h = harness();
  void h.convo.handleCommitted('Plan my night');
  await tick();
  h.replies[0].fail(new Error('Claude: invalid x-api-key'));
  await tick();
  expect(h.errors).toEqual(['Claude: invalid x-api-key']);
  expect(h.states().at(-1)).toBe('listening');
  expect(h.turns).toHaveLength(1);
  expect(h.turns[0].firstAudioMs).toBeNull();
});

test('shows a voice error and still finishes the turn', async () => {
  const h = harness();
  void h.convo.handleCommitted('Plan my night');
  await tick();
  h.replies[0].say('Start with the reading for tomorrow. ');
  h.replies[0].finish();
  h.audio[0].fail(new Error('ElevenLabs: This voice is not available on your plan'));
  await tick();
  expect(h.errors).toEqual(['ElevenLabs: This voice is not available on your plan']);
  expect(h.states().at(-1)).toBe('listening');
  expect(h.turns).toHaveLength(1);
});

test('sends only the last 20 messages to the brain', async () => {
  const h = harness();
  for (let i = 0; i < 25; i += 1) {
    void h.convo.handleCommitted(`question ${i}`);
    await tick();
    h.replies[i].finish();
    await tick();
  }
  expect(h.sent.at(-1)).toHaveLength(20);
  expect(h.sent.at(-1)!.at(-1)).toEqual({ role: 'user', content: 'question 24' });
});

test('stop silences Atlas and aborts the reply', async () => {
  const h = harness();
  await speakingTurn(h);
  h.convo.stop();
  await tick();
  expect(h.replies[0].signal.aborted).toBe(true);
  expect(h.events).toContain('cut:Start with the reading for tomorrow.');
});

test('speech that carries on after a short pause is answered as one thought', async () => {
  const h = harness();
  void h.convo.handleCommitted("What's on my calendar", { spoken: true });
  await tick();
  h.replies[0].say('You have nothing ');
  h.advance(1500);
  h.convo.handlePartial('tomorrow after');
  expect(h.replies[0].signal.aborted).toBe(true);
  void h.convo.handleCommitted('tomorrow after practice', { spoken: true });
  await tick();

  expect(h.sent[1]).toEqual([{ role: 'user', content: "What's on my calendar tomorrow after practice" }]);
  // The cut-off half is not reported as a turn of its own.
  expect(h.turns).toEqual([]);

  h.replies[1].say('Two things.');
  h.replies[1].finish();
  await tick();
  h.audio.at(-1)!.arrive();
  await tick();
  h.clips.at(-1)!.end();
  await tick();
  expect(h.turns.map((turn) => turn.user)).toEqual(["What's on my calendar tomorrow after practice"]);
});

test('a second sentence that arrives without a partial first is joined the same way', async () => {
  const h = harness();
  void h.convo.handleCommitted('Log two bottles of water', { spoken: true });
  await tick();
  h.advance(900);
  void h.convo.handleCommitted('and a protein shake', { spoken: true });
  await tick();
  expect(h.sent[1]).toEqual([{ role: 'user', content: 'Log two bottles of water and a protein shake' }]);
});

test('talking over an answer that is well under way is a new turn, not a continuation', async () => {
  const h = harness();
  void h.convo.handleCommitted('Plan my night', { spoken: true });
  await tick();
  h.replies[0].say('Start with the reading for tomorrow. ');
  h.audio.at(-1)!.arrive();
  await tick();
  h.advance(6000);
  h.convo.handlePartial('actually skip that');
  void h.convo.handleCommitted('Actually skip that', { spoken: true });
  await tick();
  expect(h.sent[1].map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
  expect(h.sent[1][2].content).toBe('Actually skip that');
  expect(h.turns[0]).toMatchObject({ user: 'Plan my night', interrupted: true });
});

test('a tap or a typed line is never joined onto what he said', async () => {
  const h = harness();
  void h.convo.handleCommitted('(screen) The timer "Reading" finished.');
  await tick();
  h.advance(500);
  void h.convo.handleCommitted('Start the next one', { spoken: true });
  await tick();
  expect(h.sent[1].at(-1)).toEqual({ role: 'user', content: 'Start the next one' });
  expect(h.sent[1][0].content).toBe('(screen) The timer "Reading" finished.');
});

test('stopping the call never carries half a sentence into the next one', async () => {
  const h = harness();
  void h.convo.handleCommitted('Remind me to', { spoken: true });
  await tick();
  h.advance(400);
  h.convo.stop();
  void h.convo.handleCommitted('What time is it', { spoken: true });
  await tick();
  expect(h.sent[1].at(-1)).toEqual({ role: 'user', content: 'What time is it' });
});

test('a request to remember or forget reaches the page and stays in the conversation so the brain knows it asked', async () => {
  const asked: Array<[string, string]> = [];
  const h = harness({ onMemory: (tag, json) => asked.push([tag, json]) });
  void h.convo.handleCommitted('Remember my ACFT is on January 12');
  await tick();
  h.replies[0].say('Got it.\n<remember>{"kind":"fact","text":"ACFT is on January 12."}</remember>');
  h.replies[0].finish();
  await tick();
  h.audio.at(-1)!.arrive();
  await tick();
  h.clips.at(-1)!.end();
  await tick();
  expect(asked).toEqual([['remember', '{"kind":"fact","text":"ACFT is on January 12."}']]);
  expect(h.events.filter((e) => e.startsWith('sentence:'))).toEqual(['sentence:Got it.']);

  void h.convo.handleCommitted('Thanks');
  await tick();
  expect(h.sent[1][1].content).toContain('<remember>');
});

test('a turn reports what it put on screen, so a typed answer that was only a graphic is not taken for no answer', async () => {
  const h = harness();
  void h.convo.handleCommitted('Show me the calendar', { silent: true });
  await tick();
  h.replies[0].say('<visual>{"type":"list","title":"This week","items":["Combatives"]}</visual>');
  h.replies[0].finish();
  await tick();
  expect(h.turns[0]).toMatchObject({ reply: '', silent: true, visuals: ['{"type":"list","title":"This week","items":["Combatives"]}'] });
  expect(h.turns[0].error).toBeUndefined();
});

test('a turn that failed says why, so the reason can be shown where he is looking', async () => {
  const h = harness();
  void h.convo.handleCommitted('Show me the calendar', { silent: true });
  await tick();
  h.replies[0].fail(new Error('Claude: overloaded'));
  await tick();
  expect(h.turns[0]).toMatchObject({ reply: '', error: 'Claude: overloaded' });
  expect(h.errors).toEqual(['Claude: overloaded']);
});

test('a spoken turn that comes back with nothing says so out loud, so silence is never the answer', async () => {
  const h = harness();
  void h.convo.handleCommitted('Can you show me my November runs?', { spoken: true });
  await tick();
  h.replies[0].finish();
  await tick();
  expect(h.audio.map((a) => a.text)).toEqual(['I lost that one. Say it again.']);
  h.audio[0].arrive();
  await tick();
  h.clips[0].end();
  await tick();
  // The stand-in line is not his answer: it is not reported as the reply and the brain never sees it.
  expect(h.turns[0]).toMatchObject({ user: 'Can you show me my November runs?', reply: '' });
  void h.convo.handleCommitted('My November runs', { spoken: true });
  await tick();
  expect(h.sent[1].some((m) => m.content.includes('I lost that one'))).toBe(false);
});

test('a typed turn or one that put up a graphic is not given the stand-in line', async () => {
  const h = harness();
  void h.convo.handleCommitted('Show me the calendar', { silent: true });
  await tick();
  h.replies[0].finish();
  await tick();
  expect(h.audio).toEqual([]);

  void h.convo.handleCommitted('Clear it');
  await tick();
  h.replies[1].say('<visual>{"type":"clear"}</visual>');
  h.replies[1].finish();
  await tick();
  expect(h.audio).toEqual([]);
});
