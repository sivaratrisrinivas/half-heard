# Half Heard

A web page where a new English teacher records one instruction and hears it back in their own voice, with the words a beginner would not know replaced by invented words. Fireworks Ultra-fast Buildathon, Indie track.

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

## Rules that are easy to break

- **Never commit API keys.** Keys live only in Vercel environment variables. Keep `.env` files in `.gitignore`; never read them into code that ships.
- **Open-weight models only** (event rule). Text models via Fireworks, transcription via Groq whisper, voice via ElevenLabs.
- **Never log recordings or transcripts.** Audio exists in server memory for one request only.
- **Deletion promises must be true.** Cloned voices are deleted at session end or within 30 minutes, plus a daily cleanup job. Never write copy that promises faster deletion than the code does.
- **Say "simulates" or "may hear"** on the page and in the README. Never "exactly what they hear".
- **The model suggests, the word list decides.** Never show a Fix it result as clear if the code check failed.
- **Limits:** 15-second recordings, 2 live sessions per browser, 8 voices at most, saved examples only below 10,000 credits.
- **Cut order if time runs short:** dog mode, then the share clip, then the Intermediate button.
- Feature freeze: Saturday 19 Dec 2026, 6 PM IST. No new features after that, only fixes.
