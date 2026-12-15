# Atlas Voice Loop Test Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A passcode-locked web page where Tyler talks, Claude Haiku 5.5 answers, and ElevenLabs v4 Turbo or Fish Audio speaks the answer, with time-to-first-audio shown per turn, so he can judge the voice loop by ear (design build step 1).

**Architecture:** The browser runs the call loop: ElevenLabs Scribe realtime (mic + VAD) produces partial and committed transcripts; a committed transcript is sent to a server function that streams Haiku text back; the text is cut into sentences and each sentence is fetched as audio from a second server function and played in order. A two-word partial while Atlas is replying interrupts it. All provider keys stay in Vercel Functions; every function checks a passcode header.

**Tech Stack:** Vite + React 18 + TypeScript (client), Vercel Functions in `api/*.js` (Node, Web `fetch` signature, ESM), `@elevenlabs/client` (Scribe), Vitest.

**Spec:** https://claude.ai/artifact/3fDC714JRPURAaVbopKuhE ("Atlas design", sections How it is built, Costs, Build order step 1)

## Global Constraints

- Live brain model: `claude-haiku-5-5`, `max_tokens` 300, streamed.
- Voice models: ElevenLabs `eleven_v4_turbo` (output `mp3_44100_128`); Fish Audio header `model: s2.1-pro`, `format: mp3`, `latency: low`.
- Ears: Scribe `modelId` `scribe_v3_live`, `CommitStrategy.VAD`, `vadSilenceThresholdSecs` 0.6, mic `echoCancellation`, `noiseSuppression`, `autoGainControl` all true.
- Keys only in server env: `ANTHROPIC_API_KEY`, `ELEVENLABS_API_KEY`, `FISH_API_KEY` (optional), `ATLAS_PASSCODE`. Nothing secret in client code or the repo.
- Every `api/*` handler rejects requests whose `x-atlas-key` header does not match `ATLAS_PASSCODE` (401), and returns 500 with a plain message when a needed env var is unset.
- Ears, brain and voice each sit behind their own module so one can be swapped without touching the others.
- Pass mark shown on screen: first audio about 1000 ms after he stops talking.
- Atlas copy rules in the system prompt: one to three short spoken sentences, first sentence under ten words, no lists or markdown, never the phrase "battle rhythm", no praise lines.

## Review Focus

1. Atlas hears its own voice through the speakers: a one-word partial must not interrupt; two or more words must. (Task 3)
2. Upstream failure (bad key, free-tier quota, voice not allowed): the error text reaches the screen and the loop goes back to listening instead of hanging. (Tasks 2, 3)
3. He starts a new sentence while a reply is still streaming: the old reply is aborted and no two audio clips overlap. (Task 3)
4. A reply with one very long sentence: no chunk sent to the voice exceeds 280 characters. (Task 1)
5. Request tampering: a voice id with path characters or text over 600 characters is refused before any provider call. (Task 2)

---

### Task 1: Sentence chunker and speech queue

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/loop/chunker.ts`, `src/loop/speech.ts`
- Test: `src/loop/chunker.test.ts`, `src/loop/speech.test.ts`

**Interfaces:**
- Produces: `createSentenceChunker(onSentence: (s: string) => void, opts?: { minChars?: number; maxChars?: number }): { push(delta: string): void; flush(): void }` (defaults 24 and 280).
- Produces: `createSpeechQueue(deps: { fetchAudio(text: string, signal: AbortSignal): Promise<Blob>; play(blob: Blob, signal: AbortSignal): Promise<void>; onFirstAudio?(): void; onIdle?(): void; onError?(e: unknown): void }): { enqueue(text: string): void; stop(): void; readonly speaking: boolean }`.

- [ ] **Step 1: Scaffold** Vite React TS project by hand (`"type": "module"`, scripts `dev`, `build`, `test: vitest run`), install `react`, `react-dom`, `@elevenlabs/client`, dev `vite`, `@vitejs/plugin-react`, `typescript`, `vitest`, `@types/react`, `@types/react-dom`.
- [ ] **Step 2: Write failing chunker tests**: emits `"Got it."`-style short sentences merged until 24 chars; `push("It is 3.5 miles. Go")` emits nothing until more text or `flush()`, and never splits inside `3.5`; deltas split mid-word reassemble; `flush()` emits the trimmed remainder once; a 700-char sentence with commas yields chunks all `<= 280`.
- [ ] **Step 3: Run** `npx vitest run src/loop/chunker.test.ts` and see it fail on the missing module.
- [ ] **Step 4: Implement `chunker.ts`.** Sentence end = `[.!?]` plus optional closing quote or bracket, followed by whitespace. Over `maxChars`, cut at the last comma or space before the limit.
- [ ] **Step 5: Write failing speech queue tests**: two enqueued texts play in enqueue order even when the second fetch resolves first; `stop()` aborts in-flight fetches and nothing plays after; `onFirstAudio` fires once per run and again after the queue goes idle and restarts; `onIdle` fires when the last clip ends; a rejected fetch calls `onError` and the queue continues.
- [ ] **Step 6: Implement `speech.ts`** with a generation counter so stale completions are ignored; fetches start at enqueue, playback is strictly sequential.
- [ ] **Step 7: Run** `npx vitest run src/loop` and see all pass. **Commit** "chunker and speech queue".

### Task 2: Server functions

**Files:**
- Create: `api/_lib/auth.js`, `api/_lib/sse.js`, `api/_lib/speak-request.js`, `api/_lib/prompt.js`, `api/brain.js`, `api/speak.js`, `api/ears-token.js`, `api/voices.js`
- Test: `api/_lib/auth.test.js`, `api/_lib/sse.test.js`, `api/_lib/speak-request.test.js`

**Interfaces:**
- Produces: `checkPasscode(request: Request, env = process.env): Response | null` (null means allowed).
- Produces: `createSseTextParser(): { feed(chunk: string): string[] }` returning the `text_delta` strings found in Anthropic SSE lines, tolerant of events split across chunks.
- Produces: `buildSpeakRequest(input: { provider: 'elevenlabs' | 'fish'; text: string; voiceId?: string }, env): { url: string; init: RequestInit }`, throwing `SpeakInputError` (has `status`) on bad input or a missing key.
- Produces HTTP: `POST /api/brain {messages}` -> `text/plain` stream; `POST /api/speak {text, provider, voiceId?}` -> `audio/mpeg` stream; `POST /api/ears-token` -> `{token}`; `GET /api/voices` -> `[{id, name}]`. Errors are JSON `{error}` with the upstream status and message.

- [ ] **Step 1: Write failing tests.** auth: unset `ATLAS_PASSCODE` -> 500; missing or wrong header -> 401; right header -> null. sse: a `content_block_delta` split across two `feed` calls yields its text once; `message_start`, `ping` and `[DONE]`-style lines yield nothing. speak-request: ElevenLabs URL is `https://api.elevenlabs.io/v1/text-to-speech/<voiceId>/stream?output_format=mp3_44100_128` with `xi-api-key` and body `model_id: "eleven_v4_turbo"`; Fish URL is `https://api.fish.audio/v1/tts` with `Authorization: Bearer`, `model: s2.1-pro`, body `format: "mp3"`, `latency: "low"`, `reference_id` only when given; voice id `../x` -> status 400; text of 601 chars -> 400; empty text -> 400; missing provider key -> 500 naming the env var.
- [ ] **Step 2: Run** `npx vitest run api` and see it fail.
- [ ] **Step 3: Implement the three `_lib` helpers.** Passcode compare uses `crypto.timingSafeEqual` over SHA-256 digests. Voice id must match `^[A-Za-z0-9]{8,64}$`. Default ElevenLabs voice id `fzpMD3Ri4HcPz6BwgeHV`.
- [ ] **Step 4: Implement the four handlers** as `export default { async fetch(request) {} }`. `brain.js` posts to `https://api.anthropic.com/v1/messages` (`anthropic-version: 2023-06-01`, `stream: true`), accepts at most 40 messages of at most 4000 chars, and pipes parsed deltas out as they arrive. `ears-token.js` posts to `https://api.elevenlabs.io/v1/single-use-token/realtime_scribe`. `voices.js` reads `https://api.elevenlabs.io/v1/voices`.
- [ ] **Step 5: Run** `npx vitest run api` and see all pass. **Commit** "server functions".

### Task 3: Conversation loop

**Files:**
- Create: `src/api.ts`, `src/loop/brain.ts`, `src/loop/conversation.ts`
- Test: `src/loop/conversation.test.ts`

**Interfaces:**
- Consumes: `createSentenceChunker`, `createSpeechQueue` (Task 1); HTTP shapes (Task 2).
- Produces: `apiFetch(path: string, init?: RequestInit): Promise<Response>` adding `x-atlas-key` from `localStorage['atlas.key']`, throwing `Error(message)` built from `{error}` on non-2xx.
- Produces: `streamReply(messages: Msg[], onDelta: (t: string) => void, signal: AbortSignal): Promise<string>`; `type Msg = { role: 'user' | 'assistant'; content: string }`.
- Produces: `createConversation(deps: { streamReply; fetchAudio; play; now(): number; onState(s: 'listening' | 'thinking' | 'speaking'): void; onTurn(t: Turn): void; onError(message: string): void }): { handlePartial(text: string): void; handleCommitted(text: string): Promise<void>; stop(): void }`; `type Turn = { user: string; reply: string; firstTokenMs: number | null; firstAudioMs: number | null; interrupted: boolean }`.

- [ ] **Step 1: Write failing tests** with a fake clock and fake deps: a committed utterance produces one `Turn` whose `firstTokenMs` and `firstAudioMs` equal the fake delays; states go thinking -> speaking -> listening; a one-word partial during a reply changes nothing; a two-word partial stops audio, aborts the stream and marks the turn `interrupted`; a second commit during a reply aborts the first and both turns are reported in order; whitespace-only commit is ignored; `streamReply` rejecting calls `onError` and ends in `listening`; only the last 20 messages are sent.
- [ ] **Step 2: Run** `npx vitest run src/loop/conversation.test.ts` and see it fail.
- [ ] **Step 3: Implement `api.ts`, `brain.ts`, `conversation.ts`.**
- [ ] **Step 4: Run** `npx vitest run` and see everything pass. **Commit** "conversation loop".

### Task 4: Ears, page and deploy

**Files:**
- Create: `src/loop/ears.ts`, `src/loop/player.ts`, `src/App.tsx`, `src/main.tsx`, `src/styles.css`, `README.md`
- Modify: `index.html`

**Interfaces:**
- Consumes: `createConversation`, `apiFetch` (Task 3).
- Produces: `startEars(h: { onPartial(t: string): void; onCommitted(t: string): void; onError(m: string): void }): Promise<{ close(): void }>`; `createPlayer(): { unlock(): void; play(blob: Blob, signal: AbortSignal): Promise<void> }` owning one `HTMLAudioElement` that is unlocked inside the Start tap.

- [ ] **Step 1: Implement `ears.ts` and `player.ts`** per Global Constraints.
- [ ] **Step 2: Build the page**: passcode entry (saved to `localStorage`), provider switch (ElevenLabs / Fish Audio), ElevenLabs voice picker fed by `/api/voices` plus a paste-an-id field, Fish voice id field, Start/Stop, state pill, live partial line, turn list with `first audio N ms` per turn (green at or under 1000), median over the session, and an error banner showing upstream messages verbatim.
- [ ] **Step 3: Verify** `npm run build` succeeds and `npx vitest run` passes; load the built page in headless Chrome with `/api/*` mocked and confirm a scripted committed transcript produces a turn row with a latency number.
- [ ] **Step 4: Deploy** to a new Vercel project `atlas` with no env values set, and confirm `/api/brain` answers 500 "ATLAS_PASSCODE is not set" (locked by default). **Commit** "page and deploy".
- [ ] **Step 5: Hand over** the URL and the four env var names Tyler must add himself.
