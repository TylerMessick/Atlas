import { beforeEach, expect, test, vi } from 'vitest';
import type { EarsHandlers } from './ears';

interface FakeConnection {
  options: Record<string, unknown>;
  closed: boolean;
  emit(event: string, data?: unknown): void;
}

const made = vi.hoisted(() => [] as FakeConnection[]);

vi.mock('@elevenlabs/client', () => ({
  CommitStrategy: { MANUAL: 'manual', VAD: 'vad' },
  RealtimeEvents: {
    PARTIAL_TRANSCRIPT: 'partial_transcript',
    COMMITTED_TRANSCRIPT: 'committed_transcript',
    INVALID_REQUEST: 'invalid_request',
    AUTH_ERROR: 'auth_error',
    ERROR: 'error',
    CLOSE: 'close',
  },
  Scribe: {
    connect(options: Record<string, unknown>) {
      const listeners = new Map<string, Array<(data: unknown) => void>>();
      const connection = {
        options,
        closed: false,
        on(event: string, listener: (data: unknown) => void) {
          listeners.set(event, [...(listeners.get(event) ?? []), listener]);
        },
        close() {
          connection.closed = true;
        },
        emit(event: string, data?: unknown) {
          for (const listener of listeners.get(event) ?? []) listener(data);
        },
      };
      made.push(connection);
      return connection;
    },
  },
}));

vi.mock('../api', () => ({ apiFetch: vi.fn(async () => Response.json({ token: 'single-use' })) }));

const tick = () => new Promise((r) => setTimeout(r, 0));

function listener() {
  const heard: string[] = [];
  const errors: string[] = [];
  const notes: string[] = [];
  let closed = 0;
  const handlers: EarsHandlers = {
    onPartial: () => {},
    onCommitted: (text) => heard.push(text),
    onError: (message) => errors.push(message),
    onNote: (text) => notes.push(text),
    onClosed: () => (closed += 1),
  };
  return { handlers, heard, errors, notes, closedCount: () => closed };
}

beforeEach(() => {
  made.length = 0;
  vi.resetModules();
});

test('listens for English only, ignores background sound and waits for the end of a thought', async () => {
  const { startEars } = await import('./ears');
  await startEars(listener().handlers);
  expect(made).toHaveLength(1);
  expect(made[0].options).toMatchObject({
    modelId: 'scribe_v3_live',
    languageCode: 'en',
    filterBackgroundAudio: true,
    commitStrategy: 'turn_prediction',
  });
  // The service refuses background filtering together with timestamps.
  expect(made[0].options.includeTimestamps).toBeUndefined();
});

test('when the service refuses those settings it carries on with plainer ones and keeps hearing', async () => {
  const { startEars } = await import('./ears');
  const l = listener();
  await startEars(l.handlers);
  made[0].emit('invalid_request', { error: 'commit_strategy is not supported' });
  made[0].emit('close');
  await tick();

  expect(made).toHaveLength(2);
  expect(made[0].closed).toBe(true);
  expect(made[1].options).toMatchObject({ commitStrategy: 'vad', filterBackgroundAudio: true, languageCode: 'en' });
  expect(l.closedCount()).toBe(0);
  expect(l.errors).toEqual([]);
  expect(l.notes.join(' ')).toContain('commit_strategy is not supported');

  made[1].emit('committed_transcript', { text: 'Plan my night' });
  expect(l.heard).toEqual(['Plan my night']);

  // The refused settings are not tried again on the next call.
  await startEars(listener().handlers);
  expect(made[2].options.commitStrategy).toBe('vad');
});

test('falls back as far as the settings that were already working, then says so and stops', async () => {
  const { startEars } = await import('./ears');
  const l = listener();
  await startEars(l.handlers);
  made[0].emit('invalid_request', { error: 'no' });
  await tick();
  made[1].emit('invalid_request', { error: 'no' });
  await tick();

  expect(made).toHaveLength(3);
  expect(made[2].options).toMatchObject({ commitStrategy: 'vad', vadSilenceThresholdSecs: 0.6, languageCode: 'en' });
  expect(made[2].options.filterBackgroundAudio).toBeUndefined();

  made[2].emit('invalid_request', { error: 'still no' });
  made[2].emit('close');
  await tick();
  expect(made).toHaveLength(3);
  expect(l.errors).toEqual(['Ears: still no']);
  expect(l.closedCount()).toBe(1);
});

test('closing stops whichever connection is live and never reports it as a drop', async () => {
  const { startEars } = await import('./ears');
  const l = listener();
  const ears = await startEars(l.handlers);
  made[0].emit('invalid_request', { error: 'no' });
  await tick();
  ears.close();
  made[1].emit('close');
  expect(made[1].closed).toBe(true);
  expect(l.closedCount()).toBe(0);
});
