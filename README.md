# Atlas

A voice assistant you talk to through the globe on its dashboard.

The browser runs the call: ElevenLabs Scribe hears you, Claude Haiku answers,
and each sentence is spoken as soon as it is written. Speaking over Atlas
stops it.

Claude Haiku answers by default. A turn goes to Claude Sonnet when you ask for
depth ("go deeper", "walk me through") or when Haiku replies with `<deeper/>` to
hand it over; the server makes that switch, the page never sees it.

After its spoken reply the brain may add one graphic as `<visual>{json}</visual>`.
The page keeps it out of the speech and draws it on the board: a timeline,
checklist, comparison, numbers, bars, a note or a quiz question.

The Connections view lists the built-in services and lets you add MCP servers
(a name, an https address and, if needed, a token). They are passed to Claude's
MCP connector, so Atlas can use them while it answers. Tokens are kept in the
browser, not on the server.

## Run it

    npm install
    npm run dev        # the page; add ?demo to the address for a simulated call
    npm test
    npm run build

The live call needs the server functions in `api/`, which run on Vercel
(`vercel dev` locally).

## Keys

Set these as environment variables on the server. They are never sent to the
browser and never stored in this repository.

| Name | For |
| --- | --- |
| `ATLAS_PASSCODE` | The passcode the page asks for. Pick a long one. |
| `ANTHROPIC_API_KEY` | Answers (Claude Haiku). |
| `ELEVENLABS_API_KEY` | Hearing (Scribe) and the ElevenLabs voice. |
| `FISH_API_KEY` | Optional. Only for the Fish Audio voice. |
| `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` | Optional. Spotify sign-in, the Now playing card and playback control. |
| `ATLAS_WEB_SEARCH` | Optional. Set to `off` to stop Atlas searching the web (it is on by default, about a cent per search). |
| `SUPABASE_SECRET_KEY` | Optional. Lets Atlas read the records a scheduled Claude task syncs into the `atlas_library` table. |

## What it keeps

Everything Atlas keeps lives in the same private Supabase project as the synced records, behind `SUPABASE_SECRET_KEY`. Each table has row level security on and no policies, so only the server can read or write it.

- `atlas_memory`: the rules he sets and the things he tells it to remember. Added from the Memory tab or by asking out loud.
- `atlas_talks`: every exchange, with a word index. Each turn the brain is given the last talks before this visit and any older ones that share words with what he just said (`atlas_recall`).
- `atlas_state`: the graphics he keeps on screen, so they follow him between devices. They are also saved in the browser.

Pictures on picture cards come from Wikipedia's public API (freely licensed lead pictures only). No key is needed.

## Layout

- `src/loop/` the call: sentence chunker, speech queue, conversation, ears, player
- `src/hud/` the dashboard: globe, the board of graphics, connections, cost estimate
- `api/` server functions: `brain`, `speak`, `ears-token`, `voices`, `status`
- `docs/superpowers/plans/` the build plan
