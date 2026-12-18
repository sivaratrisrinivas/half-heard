# Half Heard

Hear your own classroom instruction the way a beginner may hear it: the words a learner would not know are muffled in your own recording. A simulation — real learners differ.

**Live:** https://half-heard.vercel.app

<p align="center">
  <img width="700" alt="Half Heard compare screen with lost words blurred" src="docs/screenshots/laptop-04-example-compare.png">
</p>

## What it does and who it's for

For a new English teacher rehearsing before class (not during class). You record one instruction in your own voice, and Half Heard plays it back with the harder words muffled — your real recording, not a synthetic voice, and no voice cloning. It then suggests a simpler version, which you can record and compare.

1. Press **Record** and say one instruction, up to 15 seconds.
2. The sentence appears as text. Press **Beginner** (or Elementary, Intermediate) to hear your own recording with the words above that level muffled and blurred on screen in time with the audio. Switching level is instant and makes no API call.
3. Press **Fix it** for a simpler sentence. The model suggests; the word list decides. A hard word that must stay comes with a classroom hint.
4. Record the simpler sentence in your own voice and compare before and after. The words muffled are the ones you actually said.
5. **Share clip** exports a ~20-second before-and-after MP4 (1080x1920) in the browser.

Two saved examples ("Hear an example": stomach ache, scissors) are pre-recorded and pre-muffled. They need no microphone and no API calls, and they are the backup when a live service is resting.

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

- **Word timings:** Scribe returns word-level timestamps. Each lost word's window is its Scribe start/end plus 30 ms on each side, clamped to its neighbours.
- **Word levels:** each word is checked against the bundled CEFR-J Vocabulary Profile 1.5 (written form, base forms, lowest level wins; missing = lost). Names and numbers are never lost; a short allow-list covers five modern words (laptop, app, website, online, wifi). The teacher can tap a word to mark "This is a name" or "My class knows this".
- **Muffle and blur:** in the browser with Web Audio — 8th-order Butterworth low-pass at 350 Hz, 40 ms fades, loudness matched. Lost words blur on screen in time with the audio.
- **Fix it:** Fireworks writes simpler versions, code checks every word against the chosen level, retries up to 2 rounds, and adds a hint when a hard word must stay. It never shows a fix as clear if the code check failed.
- **Stack:** Next.js 16, React 19, TypeScript, Vercel. Shared limits use Upstash Redis via the Vercel Marketplace.

### What runs on Fireworks and what runs on ElevenLabs

| Service | What it does | Notes |
|---|---|---|
| **Fireworks** (`auto`, open models only) | Fix it: simpler sentence suggestions and the meaning check | Key stays on the server. Model name is logged per request; `auto` answered mostly as `deepseek-v4p1-flash-1214-ultrafast` and some `glm-5p3-flash` |
| **ElevenLabs Scribe** (`scribe_v3`) | Speech to text and word timings, plus the low-credit check | The only speech-to-text call, kept in one file `app/api/transcribe/route.ts` so it is easy to swap. Costs 330 credits per minute |
| **Your browser** | Recording, muffle, blur, level switching, share clip export | No voice cloning, no server audio storage |

### How Nexus was used

One person built this with Claude Code through Fireworks Nexus, one ticket at a time. The full session log is [`docs/nexus-log.md`](docs/nexus-log.md). The Nexus model option requested is **open only** (under review; closed models were about 0.16% of Nexus usage and must stay under 10%). The log records which model answered when shown.

Real examples from the log:

- Nexus ran the ticket 00 listening test and found that muffling the real recording at 350 Hz kept the voice while hiding the words — the simplest approach won.
- It measured a four-biquad Butterworth against the approved filter (within 0.02 dB at 500 Hz) and caught two of its own FFT bugs by matching a naive DFT.
- It showed why quiet-point snapping was the bug: trusting Scribe's own word edges with a 30 ms pad fixed all three failed ear-test clips.
- It found that Fireworks `auto` spent all 900 tokens thinking and returned `content: null` on about half the calls; raising `max_tokens` to 4096 fixed it.
- It proved the atomic Redis limit with 20 concurrent requests landing exactly on 12, and found that ffmpeg input seeking on MediaRecorder's fragmented MP4 decodes audio ~0.3 s off.

## Known limits

- **This is a simulation.** Real learners differ, and their first language matters. The page says "simulates" or "may hear", never "exactly what they hear".
- **Single words only.** Half Heard can miss phrases like "go ahead" or "hand in", where each word is easy on its own. Phrases are not being added.
- **iPhone Safari is untested on a real device.** Android Chrome passed by hand; clear iPhone audio bugs were fixed in code, but no real iPhone test has been done.
- **Not built:** dog mode, phrases, accounts, history, other languages, voice cloning.
- **Limits:** 15-second recordings, 2 live sessions per browser, 12 transcriptions and 16 Fix it requests an hour per visitor, 60 of each a day across the site.
- **Saved examples** are the backup if live calls fail or credits run low. After the free Nexus pass (ends 22 Dec 2026), Fireworks access is unconfirmed; the saved examples use no API calls.
- Hu and Nation (2000) was a reading study and Van Zeeland and Schmitt (2013) a listening study using informal stories; neither gives a 95% rule for classrooms.

### Privacy

- Your recording goes to our server and to ElevenLabs (Scribe) to be turned into text. Audio lives in server memory for one request only, is never written to disk by us, and is never logged. ElevenLabs does not publish a fixed deletion time for speech-to-text audio, and zero-retention mode is enterprise-only (checked 16 Dec 2026).
- Fix it sends only the text of your sentence to Fireworks.
- To limit use, we keep a scrambled visitor code made from your IP address for at most 1 hour; it doesn't show your IP address and is deleted automatically. Recordings and sentences are never stored in Redis.
- Words you mark "My class knows this" stay in this browser only (localStorage) and are sent with a Fix it request so suggestions skip them.
- The share clip is made in the browser; nothing is uploaded or stored.

## How to run it

Requires Node.js 20+ and npm.

```bash
git clone https://github.com/sivaratrisrinivas/half-heard.git
cd half-heard
npm install
# create .env.local with your own values (see below)
npm run dev
```

Environment variables (never commit keys; on Vercel they live in project environment variables):

| Variable | Needed for |
|---|---|
| `ELEVENLABS_API_KEY` | Speech to text (Scribe) and the low-credit check |
| `FIREWORKS_API_KEY` | Fix it |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Shared Redis counters (Upstash on Vercel Marketplace) |
| `VISITOR_HASH_SECRET` | HMAC for the scrambled visitor code (no built-in default) |
| `TRANSCRIBE_HOURLY`, `FIX_HOURLY`, `TRANSCRIBE_DAILY`, `FIX_DAILY`, `CREDIT_FLOOR` | Optional overrides; defaults 12, 16, 60, 60, 500 |

If the visitor secret or KV settings are missing, or Redis is unreachable, the site still works with per-server-copy memory limits. To test the own-sentence path locally with Fix it switched off: `FIX_DAILY=0 npm run dev`.

Checks:

```bash
npm run lint
npm run build
node scripts/test-word-levels.mjs
node scripts/test-known-words.mjs
node scripts/test-no-storage.mjs
node scripts/test-limits.mjs
node scripts/test-redis.mjs       # uses real Redis from .env.local, deletes its test keys
node scripts/test-share-clip.mjs  # needs Playwright's Chromium and ffmpeg/ffprobe
```

## Credits

- **CEFR-J Wordlist Version 1.5**, compiled by Yukio Tono, Tokyo University of Foreign Studies. Free for research and commercial use with citation. https://github.com/openlanguageprofiles/olp-en-cefrj
- **SCOWL** (Spell Checker Oriented Word Lists), Copyright 2000–2018 Kevin Atkinson, used under its permissive licence. Derived from the SCOWL Hunspell dictionaries en_US and en_GB-ise, version 2026.02.25: lowercase words only, so proper names are not in the list.
- **Atkinson Hyperlegible**, Braille Institute, used under the SIL Open Font License 1.1.

## Builder

**Srinivas** — [@sivaratrisrinivas](https://github.com/sivaratrisrinivas)
