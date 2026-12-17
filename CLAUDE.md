# Half Heard

A web page where a new English teacher records one instruction and hears it back in their own voice, with the words a beginner would not know muffled. Fireworks Ultra-fast Buildathon, Indie track.

**BRIEF.md is the source of truth.** If code and BRIEF.md disagree, stop and ask.

## Commands

The app is not scaffolded yet. After scaffolding (Next.js + TypeScript, deployed on Vercel):

- `npm install` — install dependencies
- `npm run dev` — local development server
- `npm run build` — production build

## Workflow

- Work one ticket at a time from `docs/tickets/`, in order. Update its `Status` line when you start and finish.
- Each ticket has a time limit. Past the limit, stop and report; do not silently keep going.
- After every ticket, ask: "Can I demo right now?" If not, fix that first.
- Add one row to `docs/nexus-log.md` per work session (submission requirement).
- Always print plans and results in the chat. Never put them only in the sidebar or a file.

## Session limit

- Start a new session before context reaches 150k tokens. One ticket per session is the default.
- From about 130k, don't start new work. Finish or safely stop the current piece, then write a "Handoff" section in the current ticket: what is done, what is left, what failed, decisions made, and the exact next step. Commit it, then tell the user to start a new session.
- If you can't see the token count, remind the user to run `/context` after each big piece of work.
- At the start of a session, read CLAUDE.md, BRIEF.md, the current ticket and its Handoff section.

## Rules that are easy to break

- **Never commit API keys.** Keys live only in Vercel environment variables. Keep `.env` files in `.gitignore`; never read them into code that ships.
- **Open-weight models apply to the coding agent (via Nexus) and Fix it** (Fireworks). Speech to text is ElevenLabs Scribe `scribe_v3` — the open-weight reading is being checked with the organisers (16 Dec 2026). Keep the speech-to-text call in one file, `app/api/transcribe/route.ts`, so it is easy to swap. The voice is the user's own recording, muffled in the browser (Web Audio, 350 Hz low-pass — see BRIEF.md). No voice cloning.
- **Never log recordings or transcripts.** Audio exists in server memory for one request only and is sent to ElevenLabs (Scribe) only for transcription. It is never stored, written to disk, or logged by us.
- **Privacy promises must be true.** Never write copy that promises more than the code does about what happens to recordings.
- **Say "simulates" or "may hear"** on the page and in the README. Never "exactly what they hear".
- **The model suggests, the word list decides.** Never show a Fix it result as clear if the code check failed.
- **Limits:** 15-second recordings, 2 live sessions per browser, simple per-visitor limits on ElevenLabs and Fireworks calls.
- **Cut order if time runs short:** dog mode, then the share clip, then the Intermediate button.
- Feature freeze: Saturday 19 Dec 2026, 6 PM IST. No new features after that, only fixes.

## Event rules (updated 17 Dec 2026)

- Deadline: Monday 21 Dec 2026, 10:29 AM IST. Submit by Sunday 20 Dec 2026, 10 PM IST.
- Project description: 180 characters at most.
- Demo video must use a real human voice. No AI voiceover.
- Two redacted Nexus screenshots, sent privately: Analytics > Usage, and Savings.
