# Atlas

A voice assistant you talk to through the globe on its dashboard.

The browser runs the call: ElevenLabs Scribe hears you, Claude Haiku answers,
and each sentence is spoken as soon as it is written. Speaking over Atlas
stops it. Every number on the dashboard is measured from the live call.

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

## Layout

- `src/loop/` the call: sentence chunker, speech queue, conversation, ears, player
- `src/hud/` the dashboard: globe, charts, session statistics and cost estimate
- `api/` server functions: `brain`, `speak`, `ears-token`, `voices`
- `docs/superpowers/plans/` the build plan
