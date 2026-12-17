# Half Heard

Hear your own classroom instruction the way a beginner may hear it: the words a learner would not know are muffled in your own recording. A simulation — real learners differ.

**Try it:** https://half-heard.vercel.app

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16-black?style=for-the-badge&logo=next.js&logoColor=white" alt="Next.js">
  <img src="https://img.shields.io/badge/React-19-149ECA?style=for-the-badge&logo=react&logoColor=white" alt="React">
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Vercel-black?style=for-the-badge&logo=vercel&logoColor=white" alt="Vercel">
  <img src="https://img.shields.io/badge/ElevenLabs_Scribe-000000?style=for-the-badge" alt="ElevenLabs">
  <img src="https://img.shields.io/badge/Fireworks-AI-orange?style=for-the-badge" alt="Fireworks">
  <img src="https://img.shields.io/badge/Upstash_Redis-00E9A3?style=for-the-badge&logo=upstash&logoColor=black" alt="Upstash">
</p>

<p align="center">
  <img width="390" alt="Half Heard start screen" src="docs/screenshots/phone-01-start.png">
</p>

## What it does

A new English teacher records one instruction, hears it back in their own voice with the harder words muffled, and then gets a simpler version to try.

- **Hear it:** the recording is transcribed with word timings, each word is checked against CEFR-J word levels, and the lost words are muffled in the browser with a 350 Hz low-pass filter. Lost words blur on screen in time with the audio.
- **Three learner levels:** Beginner (A1), Elementary (A2) and Intermediate (B1). Changing level re-muffles the same recording instantly, with no API call.
- **Fix it:** asks Fireworks for simpler versions, checks every word against the chosen level, asks again if needed (up to 3 tries), and adds a classroom hint when a hard word must stay. The model suggests; the word list decides.
- **Say it yourself:** record the simpler sentence in your own voice and compare the before and after. The words muffled are the ones you actually said.
- **Saved examples:** two pre-recorded, pre-muffled journeys behind "Hear an example" (stomach ache first, scissors second). They use no microphone and no API calls, and are the backup when a live service is resting.
- **Own sentence fallback:** if Fix it fails or is capped, the page keeps your result and lets you type a simpler sentence, shows which words would be lost, and records the after as usual.
- **Limits:** 15-second recordings, two live sessions per browser (saved examples do not count), 12 transcriptions and 16 Fix it requests an hour per visitor, and 60 of each a day across the site.

## How it works

```mermaid
flowchart LR
  A[Browser recording] --> B["/api/transcribe"]
  B --> C[ElevenLabs Scribe v3]
  C --> D[Word levels: CEFR-J + SCOWL]
  D --> E[Web Audio muffle + blur]
  E --> F["/api/fix"]
  F --> G[Fireworks auto: open models]
  G --> D
  E --> H[Compare before and after]
```

| Part | Use |
|---|---|
| App | Next.js 16, React 19, TypeScript, Vercel |
| Speech to text | ElevenLabs Scribe `scribe_v3` with word timings; kept in one file, `app/api/transcribe/route.ts`, so it is easy to swap |
| Fix it | Fireworks `auto`, open models only |
| Word levels | CEFR-J Vocabulary Profile 1.5 bundled in `lib/word-levels.mjs` |
| English word check | SCOWL lowercase word list in `lib/english-words.mjs`, loaded on demand |
| Voice | Your own recording, muffled in the browser with Web Audio (8th-order Butterworth low-pass, 350 Hz). No voice cloning |
| Shared limits | Upstash Redis via Vercel Marketplace (REST API) |

### How Nexus was used

The coding agent worked through Fireworks Nexus, one ticket at a time, with the session log in [`docs/nexus-log.md`](docs/nexus-log.md). The Nexus model option requested is **open only** (under review; closed models were about 0.16% of Nexus usage and must stay under 10%). The log records which model answered when shown and what each session built or learned.

The speech-to-text call stays in `app/api/transcribe/route.ts` because whether open-weight models are required for speech to text is being checked with the organisers (16 Dec 2026). The open-weight rule applies to the coding agent via Nexus and to Fix it.

### Getting started

Requires Node.js 20+ and npm.

```bash
git clone https://github.com/sivaratrisrinivas/half-heard.git
cd half-heard
npm install
# create .env.local with your own values (see the table below)
npm run dev
```

Environment variables (never commit keys; on Vercel they live in project environment variables):

| Variable | Needed for |
|---|---|
| `ELEVENLABS_API_KEY` | Speech to text (Scribe) and the low-credit check |
| `FIREWORKS_API_KEY` | Fix it |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Shared Redis counters (Upstash on Vercel Marketplace) |
| `VISITOR_HASH_SECRET` | HMAC for the scrambled visitor code (no built-in default) |
| `TRANSCRIBE_HOURLY`, `FIX_HOURLY`, `TRANSCRIBE_DAILY`, `FIX_DAILY`, `CREDIT_FLOOR` | Optional limit overrides; defaults 12, 16, 60, 60, 500 |

If the visitor secret or KV settings are missing, or Redis is unreachable, the site still works using per-server-copy memory limits. To test the own-sentence path locally with Fix it switched off: `FIX_DAILY=0 npm run dev`.

Checks:

```bash
npm run lint
npm run build
node scripts/test-word-levels.mjs
node scripts/test-no-storage.mjs
node scripts/test-limits.mjs
node scripts/test-redis.mjs   # uses real Redis from .env.local, deletes its test keys
```

## Limits and privacy

This is a simulation. Real learners differ, and their first language matters. A word list cannot tell you exactly what someone understands. The page says "simulates" or "may hear", never "exactly what they hear".

- Your recording goes to our server and to ElevenLabs (Scribe) to be turned into text. Audio lives in server memory for one request only, is never written to disk by us, and is never logged. ElevenLabs does not publish a fixed deletion time for speech-to-text audio, and zero-retention mode is enterprise-only (checked 16 Dec 2026).
- Fix it sends only the text of your sentence to Fireworks.
- To limit use, we keep a scrambled visitor code made from your IP address for a short time. The code doesn't show your IP address, and it is deleted automatically (the longest any visitor key is kept is 1 hour). Recordings and sentences are never stored in Redis.
- Words you mark "My class knows this" are remembered in this browser only (local storage). They are sent to our server with a Fix it request so suggestions skip them, and nowhere else.
- Known gap: knowing "hand" and "in" does not mean knowing "hand in". Half Heard checks single words and can miss phrases like "go ahead".

## Credits

- **CEFR-J Wordlist Version 1.5**, compiled by Yukio Tono, Tokyo University of Foreign Studies. Free for research and commercial use with citation. https://github.com/openlanguageprofiles/olp-en-cefrj
- **SCOWL** (Spell Checker Oriented Word Lists), Copyright 2000–2018 Kevin Atkinson, used under its permissive licence. Derived from the SCOWL Hunspell dictionaries en_US and en_GB-ise, version 2026.02.25 (https://github.com/en-wl/wordlist/releases/tag/rel-2026.02.25): lowercase words only, so proper names are not in the list.
- **Atkinson Hyperlegible**, Braille Institute, used under the SIL Open Font License 1.1.

## Builder

**Srinivas** — [@sivaratrisrinivas](https://github.com/sivaratrisrinivas)
