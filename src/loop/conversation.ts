import type { Msg } from './brain';
import { createSentenceChunker } from './chunker';
import { createSpeechQueue } from './speech';
import { createReplySplitter } from './splitter';

export type LoopState = 'listening' | 'thinking' | 'speaking';

export interface Turn {
  user: string;
  reply: string;
  /** Milliseconds from when he stopped talking to the first text from the brain. */
  firstTokenMs: number | null;
  /** Milliseconds from when he stopped talking to the first sound from Atlas. */
  firstAudioMs: number | null;
  interrupted: boolean;
  /** Set when he typed the turn: it was answered in text and nothing was spoken. */
  silent?: boolean;
  /** The graphics this turn put on screen, as raw JSON. An answer can be a graphic with no words. */
  visuals?: string[];
  /** Why the turn failed, when it did. */
  error?: string;
}

export interface ConversationDeps {
  streamReply(messages: Msg[], onDelta: (text: string) => void, signal: AbortSignal): Promise<string>;
  fetchAudio(text: string, signal: AbortSignal): Promise<Blob>;
  play(blob: Blob, signal: AbortSignal): Promise<void>;
  now(): number;
  /**
   * How long before a sentence is handed over he actually stopped talking: the
   * silence the ears wait for. Added to both timings so they count the wait he feels.
   */
  heardDelayMs?: number;
  onState(state: LoopState): void;
  onTurn(turn: Turn): void;
  onError(message: string): void;
  /** Each sentence as it is handed to the voice. Optional; the page uses it for captions and cost. */
  onSentence?(sentence: string): void;
  /** The graphic the brain added to this reply, as raw JSON. Optional; the page draws it. */
  onVisual?(json: string): void;
  /** Something the brain was asked to record, as raw JSON. Optional; the page queues it for his sheet. */
  onLog?(json: string): void;
  /** A request to play, pause or skip music, as raw JSON. Optional; the page passes it to Spotify. */
  onMusic?(json: string): void;
  /** A rule or fact to keep, or one to drop, as raw JSON. Optional; the page passes it to his memory store. */
  onMemory?(tag: 'remember' | 'forget', json: string): void;
}

export interface Conversation {
  handlePartial(text: string): void;
  /**
   * One thing he said, typed or tapped. A silent turn is answered in text only.
   * A spoken turn that follows closely on the last spoken one is joined to it.
   */
  handleCommitted(text: string, options?: { silent?: boolean; spoken?: boolean }): Promise<void>;
  stop(): void;
}

// How much recent conversation the brain sees on each turn.
const HISTORY_SENT = 20;
// Spoken when a turn comes back with no words and nothing for the screen, so he is never left with silence.
const NOTHING_CAME_BACK = 'I lost that one. Say it again.';
// A single stray word is usually Atlas hearing itself or a cough; two words is him talking.
const WORDS_TO_INTERRUPT = 2;
// He paused mid-thought and carried on: speech that resumes this soon after a sentence was handed over is the rest of it.
const CONTINUES_WITHIN_MS = 2500;

interface ActiveTurn {
  user: string;
  /** His words as they sit in the conversation, so they can be taken back out if he turns out not to be finished. */
  message: Msg;
  /** The words to speak, without any graphic. */
  reply: string;
  /** The blocks that came after the words, as written, so the brain sees them again next turn. */
  blocks: string[];
  visuals: string[];
  error: string;
  silent: boolean;
  /** He said it out loud, as opposed to typing it or tapping a card. */
  spoken: boolean;
  heardAt: number;
  firstTokenMs: number | null;
  firstAudioMs: number | null;
  interrupted: boolean;
  streamDone: boolean;
  controller: AbortController;
}

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));
const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/**
 * The call loop: one utterance in, one spoken reply out, with interruptions.
 * It knows nothing about microphones, speakers or networks; those arrive as deps.
 */
export function createConversation(deps: ConversationDeps): Conversation {
  const history: Msg[] = [];
  const heardDelay = deps.heardDelayMs ?? 0;
  let active: ActiveTurn | null = null;
  /** The first part of a sentence he is still in the middle of, waiting for the rest. */
  let carried = '';

  const speech = createSpeechQueue({
    fetchAudio: deps.fetchAudio,
    play: deps.play,
    onFirstAudio() {
      if (!active) return;
      if (active.firstAudioMs === null) active.firstAudioMs = Math.round(deps.now() - active.heardAt + heardDelay);
      deps.onState('speaking');
    },
    onIdle() {
      // Idle between sentences is normal while the brain is still writing.
      if (active?.streamDone) finish(active);
    },
    onError(error) {
      deps.onError(errorMessage(error));
    },
  });

  function finish(turn: ActiveTurn) {
    if (active !== turn) return;
    active = null;
    const reply = turn.reply.trim();
    // The brain sees its own graphic again next turn, so it knows what is on screen and keeps the format.
    const said = [reply, ...turn.blocks].filter(Boolean).join('\n');
    if (said) history.push({ role: 'assistant', content: said });
    deps.onTurn({
      user: turn.user,
      reply,
      firstTokenMs: turn.firstTokenMs,
      firstAudioMs: turn.firstAudioMs,
      interrupted: turn.interrupted,
      ...(turn.silent ? { silent: true } : {}),
      ...(turn.visuals.length ? { visuals: turn.visuals } : {}),
      ...(turn.error ? { error: turn.error } : {}),
    });
    deps.onState('listening');
  }

  function interrupt(byHim = true) {
    const turn = active;
    if (!turn) return;
    turn.interrupted = true;
    turn.controller.abort();
    speech.stop();
    if (byHim && turn.spoken && deps.now() - turn.heardAt <= CONTINUES_WITHIN_MS) {
      // He was not finished. Take that half back out of the conversation and hold it for the rest,
      // so the brain answers the whole sentence once instead of each half separately.
      active = null;
      const at = history.lastIndexOf(turn.message);
      if (at !== -1) history.splice(at, 1);
      carried = turn.user;
      deps.onState('listening');
      return;
    }
    finish(turn);
  }

  return {
    handlePartial(text) {
      if (active && wordCount(text) >= WORDS_TO_INTERRUPT) interrupt();
    },

    async handleCommitted(text, options) {
      const said = text.trim();
      if (!said) return;
      interrupt();
      const spoken = Boolean(options?.spoken);
      // Speech he paused in the middle of is never dropped: it joins what he says next, and stands on its own before a typed turn.
      if (carried && !spoken) {
        history.push({ role: 'user', content: carried });
        history.push({ role: 'assistant', content: '(He moved on before this was answered.)' });
      }
      const user = spoken && carried ? `${carried} ${said}` : said;
      carried = '';

      const message: Msg = { role: 'user', content: user };
      history.push(message);
      const turn: ActiveTurn = {
        user,
        message,
        reply: '',
        blocks: [],
        visuals: [],
        error: '',
        silent: Boolean(options?.silent),
        spoken,
        heardAt: deps.now(),
        firstTokenMs: null,
        firstAudioMs: null,
        interrupted: false,
        streamDone: false,
        controller: new AbortController(),
      };
      active = turn;
      deps.onState('thinking');

      const chunker = createSentenceChunker((sentence) => {
        if (active !== turn) return;
        deps.onSentence?.(sentence);
        speech.enqueue(sentence);
      });

      const splitter = createReplySplitter(
        (spoken) => {
          turn.reply += spoken;
          if (!turn.silent) chunker.push(spoken);
        },
        (tag, json) => {
          turn.blocks.push(`<${tag}>${json}</${tag}>`);
          if (tag === 'visual') {
            turn.visuals.push(json);
            deps.onVisual?.(json);
          } else if (tag === 'log') deps.onLog?.(json);
          else if (tag === 'music') deps.onMusic?.(json);
          else deps.onMemory?.(tag, json);
        },
      );

      try {
        await deps.streamReply(
          history.slice(-HISTORY_SENT),
          (delta) => {
            if (active !== turn) return;
            if (turn.firstTokenMs === null) turn.firstTokenMs = Math.round(deps.now() - turn.heardAt + heardDelay);
            splitter.push(delta);
          },
          turn.controller.signal,
        );
        if (active !== turn) return;
        splitter.flush();
        chunker.flush();
        turn.streamDone = true;
        if (!turn.silent && !turn.reply.trim() && turn.blocks.length === 0) {
          // Nothing to say and nothing to show. Tell him, without making it part of the conversation.
          deps.onSentence?.(NOTHING_CAME_BACK);
          speech.enqueue(NOTHING_CAME_BACK);
        }
        if (!speech.speaking) finish(turn);
      } catch (error) {
        // An interruption aborts the stream on purpose and has already reported the turn.
        if (active !== turn) return;
        turn.error = errorMessage(error);
        deps.onError(turn.error);
        speech.stop();
        finish(turn);
      }
    },

    stop() {
      interrupt(false);
      carried = '';
    },
  };
}
