# 08 — Polish and limits

Status: done 18 Dec 2026 (10 full live runs passed; iPhone Safari still untested; only bug fixes from now on)
Time limit: 4 hours
Depends on: all previous tickets

Loading states, error messages, per-visitor limits, privacy note, saved examples — everything that makes the demo survive strangers.

## Done when

The whole demo path runs 10 times in a row, with every failure written down.

## Checklist (test by hand)

- [x] Loading states and error messages on every waiting step (17 Dec 2026; see notes)
- [ ] iPhone Safari tested on the live page: record, hear the beginner version, correct a word, and play the saved example after a tap (Android Chrome passed 17 Dec 2026; iPhone Safari is still untested as of 18 Dec 2026 — clear code bugs fixed, no real iPhone test)
- [x] Simple per-visitor limits on ElevenLabs and Fireworks calls are enforced, with a polite message when hit (17 Dec 2026, mocked and real-Redis tests; see Credit protection)
- [x] Two live sessions per browser (count in localStorage), then a polite message (hand test passed 17 Dec 2026)
- [x] The privacy note states exactly what happens to the recording: it goes to our server and to ElevenLabs to be turned into text, is held in memory for one request only, and is never stored by us — never promise more than the code does. ElevenLabs does not publish a fixed deletion time for speech-to-text audio, and zero-retention mode is enterprise-only (checked 16 Dec 2026), so the note must not promise deletion times or "never stored" on their side
- [x] Saved examples: the two journeys in BRIEF.md (stomach ache, scissors), pre-recorded and pre-muffled ahead of time, no API calls, labeled as saved examples (tested by the share-clip browser test, 0 `/api/` calls)
- [x] Saved examples are the backup if live calls fail during judging (shown when credits are low or a live call fails)
- [x] Every saved-example fixed version passes the word-level check or shows a hint (tested in `scripts/test-word-levels.mjs` and the browser tests)
- [x] The CEFR-J credit is shown on the page (`/about`)
- [x] The whole demo path runs 10 times; every failure is written down (10 full live runs passed, 18 Dec 2026, no failures reported)
- [ ] Fireworks still works after the Nexus pass ends: the pass lasts 7 days from 16 Dec 2026 (ends 23 Dec 2026), and judges may test the app later. Check `/api/health` and a Fix it call after it ends; if Fireworks stops working, switch to a working key or model, or make sure the saved examples cover it (not yet due; saved examples cover it if it stops)

## Notes

- ElevenLabs credit check (16 Dec 2026, Starter plan): 40,000 credits a month, 10,257 used, so about 90 minutes of Scribe left this month at 330 credits a minute; resets 9 Jan 2027. A full demo session uses 2 transcriptions of ~15 s, about 165 credits, so ~360 sessions a month at this rate. Before launch: check the balance on the ElevenLabs dashboard (`/v1/user/subscription`), and when credits run out show the saved examples with a friendly message. Training use of uploaded content can be opted out in the account's "Data use" menu — decide whether to say anything about that on the page.

## Credit protection (17 Dec 2026)

- **Done:** shared counters in Upstash Redis via Vercel Marketplace (`KV_REST_API_URL`, `KV_REST_API_TOKEN`), every key prefixed with `VERCEL_ENV` (`production`/`preview`/`local`); visitor key is HMAC-SHA256 of the IP only from `x-vercel-forwarded-for` with `VISITOR_HASH_SECRET`, no user agent; sliding window 12 transcriptions and 16 Fix it requests an hour per visitor, 60 a day for each across the site; atomic Lua scripts check-and-increase, and rejected requests never raise the daily cap; in-memory fallback per server copy if Redis is down; ElevenLabs `/v1/user/subscription` check (200, 29,699 credits left on 17 Dec) cached 5 minutes, fails open; if the check fails the request is allowed and the daily cap applies; low credits or service failures return a `fallback` code so the page shows the saved examples; Fix it failure/cap shows "Suggestions are resting. Try your own simpler sentence." with a typed sentence, live lost-word preview, recording the after as usual, saved examples as second choice; after-transcription failure keeps the before result on screen; two live sessions per browser counted only on a successful before transcription (redo/silence/errors never count, after never blocked), localhost bypass and reset button in local test controls; privacy note updated with the scrambled visitor code.
- **Server checks before paid calls:** transcribe rejects Content-Length over 3 MB before reading and reads with a 3 MB stream cap, then WAV/mono/15 s; fix rejects bodies over 8 KB, then sentence ≤ 500 chars, ≤ 30 names, level. Order on both routes: size/format, visitor limit, low-credit check (transcribe), daily cap, paid call.
- **Tests (mocked, no credits):** `node scripts/test-limits.mjs` 74 passed; covers each limit, order of checks, 20 concurrent against limit 12, Redis down, low credits, credit-check failure, Fix it down, transcribe down, HMAC/IP-only visitor key, env prefix, missing secret or KV settings falling back to memory limits, FIX_DAILY=0, /api/health limits flag, and the journey with the first recording redone twice. Real Redis: `node scripts/test-redis.mjs` 9 passed, no ElevenLabs or Fireworks calls, test keys deleted.
- **Changed from plan:** Redis env names `KV_REST_API_*` as instructed; Redis-down fallback still enforces limits per server copy rather than allowing every request; `scripts/test-no-storage.mjs` now expects the credit-check call plus speech-to-text (2 ElevenLabs calls); missing `VISITOR_HASH_SECRET` or KV settings uses memory limits (never a built-in default secret); `/api/health` has `limits: true` only when the secret is set and Redis answers; `FIX_DAILY=0` really means zero.
- **About page privacy line:** "The code doesn't show your IP address, and it is deleted automatically." True because every Redis visitor key gets `PEXPIRE` of the 1-hour window; longest any visitor key is kept is 1 hour.

## Part 1–4 (17 Dec 2026)

- **My class knows this:** in the word edit box beside "This is a name" (shown for lost words and already-known words). Tapping it unmuffles and unblurs the word right away, updates the count, and covers its other forms (cut/cuts/cutting, dotted/dot; irregulars via base forms like went/go). Undo is in the same box ("My class doesn't know this") and on a "Your class knows: word (undo)" line under the sentence. Words live in localStorage (`hh-known-words`) in this browser only; the privacy note on /about and README say so and say they are sent with a Fix it request. Fix it server (`/api/fix` accepts `known`, validated ≤ 100 words ≤ 40 chars, added to allowed words and to `lostWordsAtLevel` checks) and the "after" result treat them as known. Saved examples never receive known forms and always start in their original state. Logic in `lib/word-levels.mjs` (`wordFamilyForms`, `knownWordForms`, `isKnownWord`) and `lib/known-words.mjs`.
- **Loading and error states:** microphone blocked, silence, too short/long, unreadable, no internet, slow/dropped connection (8 s "Still working…" note, 25 s timeout), transcription failing, Fix it slow (5 s note) or failing/timed out/capped, per-visitor/daily limits, two live sessions, saved example load failure. Network/service/timeout failures keep the recording and offer "Try again with this recording" (before and after). A blocked microphone on "Record again" or "Say it again" no longer wipes the result the teacher already has; errors show on the hear/fix/compare screens too. Fix it failure keeps the sentence and recording and adds "Try Fix it again" beside the own-sentence fallback.
- **iPhone Safari code review (clear bugs fixed):** set `navigator.audioSession.type` to `playback` before playing (speaker/media volume, silent switch where Safari 16.4+ supports it) and `play-and-record` while using the mic; bounded `AudioContext.resume()` wait to 400 ms so auto-play after an await cannot hang on iOS and the Play button is the fallback. Still needs a real iPhone: MediaRecorder MP4/AAC recording and `decodeAudioData` on the produced file; older iOS without `audioSession` (silent switch and earpiece routing); first sound after a tap on the live page; Bluetooth/lock-screen routing.
- **Pitch:** BRIEF.md and /about say "I couldn't find a tool that does this for what you say out loud", it is for rehearsing before class (not during), Hu and Nation (2000) was a reading study and Van Zeeland and Schmitt (2013) a listening study with informal stories, 95% is not a classroom rule, and the app checks single words and can miss phrases like "go ahead".
- **Tests:** `node scripts/test-known-words.mjs` 26 passed (families, forms, levels, Fix it check, allowed list, storage, saved examples original state). Existing checks re-run: `test-word-levels.mjs` pass, `test-no-storage.mjs` pass, `test-limits.mjs` 74 passed, `test-redis.mjs` 9 passed, `npm run lint` 0 errors, `npm run build` pass.

## Handoff (17 Dec 2026, part 1–4 pushed)

- **Done:** everything in "Credit protection" and "Part 1–4" above, committed and pushed to main. Both hand tests passed earlier (Fix it switched off, live two-session limit).
- **Left:**
  - Real iPhone Safari check on the live page: record, hear Beginner version, tap a word → "My class knows this", play the saved example after a tap; note silent switch and volume after mic use (see list above).
  - 10 full demo runs in a row, every failure written down.
  - Confirm live `/api/health` shows `limits: true` after deploy.
- **Exact next step:** deploy and test on a real iPhone Safari (live URL), then do the 10 demo runs and write down every failure.

## Close-out (18 Dec 2026)

- 10 full demo runs on the live site passed with no failures (Srinivas, 18 Dec 2026). The share clip was approved the same day.
- Live `/api/health` after the share-clip merge: `{"elevenlabs":true,"fireworks":true,"limits":true}`.
- iPhone Safari is still untested on a real device. Do not claim it works.
- Only bug fixes from now on (feature freeze).

## Out of scope

- **Dog mode:** not doing.
- **Phrases:** not doing. Half Heard checks single words and can miss phrases like "go ahead"; this is stated in Limits.
- New features.
