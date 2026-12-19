# Half Heard

New English teachers can't hear which of their own words a beginner will miss. A teacher thinks they are being clear, and students are lost. Half Heard plays back a teacher's own instruction with the harder words muffled, so they can hear the problem and fix it.

Half Heard is a web page. A new English teacher rehearsing before class (not during class) records one instruction in their own voice. The page plays it back with the words a learner would not know muffled — their real recording, not a synthetic voice, and no voice cloning — then suggests a simpler version to record and compare. It is a simulation: real learners differ, and the page says "may hear", never "exactly what they hear".

I couldn't find a tool that does this for what you say out loud.

**Live:** https://half-heard.vercel.app

<p align="center">
  <img width="700" alt="Half Heard Compare screen: From 4 missed words to 1, with the before sentence's lost words blurred beside the simpler sentence" src="docs/screenshots/redesign/laptop-05-compare-saved.png">
</p>

## What it does

1. Press **Record** and say one instruction, up to 15 seconds. Then press **Stop**.
2. Your recording plays back by itself as a beginner may hear it: your own voice, with the words above that level muffled and blurred on screen in time with the audio. The page says how many words a beginner may miss. The small **Beginner** link opens Elementary and Intermediate; switching level is instant and makes no API call. Tap a word to mark it as a name, say "My class knows this", or correct it.
3. Press **Make it simpler** for a simpler sentence. The model suggests; the word list decides. A hard word that must stay comes with a classroom hint beside it. **Another idea** and **Write my own** are there if you want something else. If no simpler sentence comes back, the page says so and offers **Try again** or writing your own.
4. Press **Say it yourself**, record the simpler sentence in your own voice, and see **Compare**: "From 4 missed words to 1", using the real numbers, with Before and Now side by side. The words muffled are the ones you actually said.
5. **Share clip** exports a ~20-second before-and-after MP4 (1080x1920) in the browser.

Two saved examples are pre-recorded and pre-muffled at Beginner: **Hear an example** opens the scissors sentence, and **Another example** on its Compare screen opens stomach ache. They need no microphone and no API calls, and they are the backup when a live service is resting.

## How Nexus was used

Built with Claude Code through Fireworks Nexus, one ticket at a time, with open models; closed models were about 0.16% of usage as of 18 Dec. The full session log is [`docs/nexus-log.md`](docs/nexus-log.md).

**The voice clone that didn't sound like me.** We first tried cloning the teacher's voice and having it say the sentence with hard words replaced. People listened and scored the clips, and the clones didn't sound enough like the speaker (7/10 at best, and louder recordings made it worse). Claude Code through Nexus built the test tools, generated and shuffled the clips, and measured them. What worked: keep the real recording and muffle only the lost words with a 350 Hz low-pass filter. People listened to that version and missed "scissors", "drawer" and "dotted" while still hearing it as the speaker's own voice.

**Cutting the muffling at the right moments.** The first muffle edges snapped to quiet points in the audio, and people listening flagged three clips as wrong: one muffle ran into the next word, another stopped short and left the end of a word clear. Claude Code through Nexus analysed the timings against the recordings, rendered new clips, and measured that each lost word dropped 27–58 dB in high frequencies. What worked: trust the speech-to-text word edges with 30 ms added on each side, never crossing into the next word. People listened again and all three clips passed.

**The visitor limit that held when 20 requests arrived at once.** Checking a counter and then increasing it can let two requests slip through together. Claude Code through Nexus wrote the check-and-increase as one atomic Redis script and a test that fired 20 requests at once against a limit of 12. What worked: exactly 12 were allowed and 8 refused, and the same held against real Redis.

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
- **Make it simpler:** Fireworks writes simpler versions, code checks every word against the chosen level, retries up to 2 rounds, and adds a hint when a hard word must stay. It never shows a fix as clear if the code check failed.

### What runs on Fireworks and what runs on ElevenLabs

| Service | What it does | Notes |
|---|---|---|
| **Fireworks** (`auto`, open models only) | Make it simpler: simpler sentence suggestions and the meaning check | Key stays on the server. Model name is logged per request; `auto` answered mostly as `deepseek-v4p1-flash-1214-ultrafast` and some `glm-5p3-flash` |
| **ElevenLabs Scribe** (`scribe_v3`) | Speech to text and word timings, plus the low-credit check | The only speech-to-text call, kept in one file `app/api/transcribe/route.ts` so it is easy to swap. Costs 330 credits per minute |
| **Your browser** | Recording, muffle, blur, level switching, share clip export | No voice cloning, no server audio storage |

## Known limits

- **This is a simulation.** Real learners differ, and their first language matters. A word list cannot tell you exactly what someone understands.
- **Single words only.** Half Heard can miss phrases like "go ahead" or "hand in", where each word is easy on its own. Phrases are not being added.
- **iPhone Safari is untested on a real device.** Android Chrome passed by hand; clear iPhone audio bugs were fixed in code, but no real iPhone test has been done.
- **Not built:** dog mode, phrases, accounts, history, other languages, voice cloning.
- **Limits:** 15-second recordings, 2 live sessions per browser, 12 transcriptions and 16 simpler-sentence requests an hour per visitor, 60 of each a day across the site.
- **Saved examples** are the backup if live calls fail or credits run low. After the free Nexus pass (ends 22 Dec 2026), Fireworks access is unconfirmed; the saved examples use no API calls.
- Hu and Nation (2000) was a reading study and Van Zeeland and Schmitt (2013) a listening study using informal stories; neither gives a 95% rule for classrooms.

### Privacy

- Your recording goes to our server and to ElevenLabs (Scribe) to be turned into text. Audio lives in server memory for one request only, is never written to disk by us, and is never logged. ElevenLabs does not publish a fixed deletion time for speech-to-text audio, and zero-retention mode is enterprise-only (checked 16 Dec 2026).
- Make it simpler sends your sentence to Fireworks, along with the chosen level, any words you marked as names, and your "My class knows this" words.
- To limit use, we keep a scrambled visitor code made from your IP address for at most 1 hour; it doesn't show your IP address and is deleted automatically. Recordings and sentences are never stored in Redis.
- Words you mark "My class knows this" stay in this browser only (localStorage).
- The share clip is made in the browser; nothing is uploaded or stored.

## Technical details and how to run it

**Stack:** Next.js 16, React 19, TypeScript, Vercel. Shared limits use Upstash Redis via the Vercel Marketplace.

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
| `FIREWORKS_API_KEY` | Make it simpler |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Shared Redis counters (Upstash on Vercel Marketplace) |
| `VISITOR_HASH_SECRET` | HMAC for the scrambled visitor code (no built-in default) |
| `TRANSCRIBE_HOURLY`, `FIX_HOURLY`, `TRANSCRIBE_DAILY`, `FIX_DAILY`, `CREDIT_FLOOR` | Optional overrides; defaults 12, 16, 60, 60, 500 |

If the visitor secret or KV settings are missing, or Redis is unreachable, the site still works using per-server-copy memory limits. To test the write-your-own path locally with simpler sentences switched off: `FIX_DAILY=0 npm run dev`.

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
# real-browser screens (fake mic, mocked services, text contrast on every screen):
npx next start -p 3123 & BASE=http://localhost:3123 node scripts/test-ui-journeys.mjs
```

## Credits

- **CEFR-J Wordlist Version 1.5**, compiled by Yukio Tono, Tokyo University of Foreign Studies. Free for research and commercial use with citation. https://github.com/openlanguageprofiles/olp-en-cefrj
- **SCOWL** (Spell Checker Oriented Word Lists), Copyright 2000–2018 Kevin Atkinson, used under its permissive licence. Derived from the SCOWL Hunspell dictionaries en_US and en_GB-ise, version 2026.02.25: lowercase words only, so proper names are not in the list.
- **Atkinson Hyperlegible**, Braille Institute, used under the SIL Open Font License 1.1.

## Builder

**Srinivas** — [@sivaratrisrinivas](https://github.com/sivaratrisrinivas)
