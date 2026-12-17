# 08 — Polish and limits

Status: in progress (credit protection built and tested 17 Dec 2026; rest of checklist pending)
Time limit: 4 hours
Depends on: all previous tickets

Loading states, error messages, per-visitor limits, privacy note, saved examples — everything that makes the demo survive strangers.

## Done when

The whole demo path runs 10 times in a row, with every failure written down.

## Checklist (test by hand)

- [ ] Loading states and error messages on every waiting step
- [ ] iPhone Safari tested on the live page: record, hear the beginner version, correct a word, and play the saved example after a tap (Android Chrome passed 17 Dec 2026)
- [ ] Simple per-visitor limits on ElevenLabs and Fireworks calls are enforced, with a polite message when hit
- [ ] Two live sessions per browser (count in localStorage), then a polite message
- [ ] The privacy note states exactly what happens to the recording: it goes to our server and to ElevenLabs to be turned into text, is held in memory for one request only, and is never stored by us — never promise more than the code does. ElevenLabs does not publish a fixed deletion time for speech-to-text audio, and zero-retention mode is enterprise-only (checked 16 Dec 2026), so the note must not promise deletion times or "never stored" on their side
- [ ] Saved examples: the three sentences in BRIEF.md, pre-recorded and pre-muffled ahead of time, no API calls, labeled as saved examples
- [ ] Saved examples are the backup if live calls fail during judging
- [ ] Every saved-example fixed version passes the word-level check or shows a hint
- [ ] The CEFR-J credit is shown on the page
- [ ] The whole demo path runs 10 times; every failure is written down
- [ ] Fireworks still works after the Nexus pass ends: the pass lasts 7 days from 16 Dec 2026 (ends 23 Dec 2026), and judges may test the app later. Check `/api/health` and a Fix it call after it ends; if Fireworks stops working, switch to a working key or model, or make sure the saved examples cover it

## Notes

- ElevenLabs credit check (16 Dec 2026, Starter plan): 40,000 credits a month, 10,257 used, so about 90 minutes of Scribe left this month at 330 credits a minute; resets 9 Jan 2027. A full demo session uses 2 transcriptions of ~15 s, about 165 credits, so ~360 sessions a month at this rate. Before launch: check the balance on the ElevenLabs dashboard (`/v1/user/subscription`), and when credits run out show the saved examples with a friendly message. Training use of uploaded content can be opted out in the account's "Data use" menu — decide whether to say anything about that on the page.

## Credit protection (17 Dec 2026)

- **Done:** shared counters in Upstash Redis via Vercel Marketplace (`KV_REST_API_URL`, `KV_REST_API_TOKEN`), every key prefixed with `VERCEL_ENV` (`production`/`preview`/`local`); visitor key is HMAC-SHA256 of the IP only from `x-vercel-forwarded-for` with `VISITOR_HASH_SECRET`, no user agent; sliding window 12 transcriptions and 16 Fix it requests an hour per visitor, 60 a day for each across the site; atomic Lua scripts check-and-increase, and rejected requests never raise the daily cap; in-memory fallback per server copy if Redis is down; ElevenLabs `/v1/user/subscription` check (200, 29,699 credits left on 17 Dec) cached 5 minutes, fails open; if the check fails the request is allowed and the daily cap applies; low credits or service failures return a `fallback` code so the page shows the saved examples; Fix it failure/cap shows "Suggestions are resting. Try your own simpler sentence." with a typed sentence, live lost-word preview, recording the after as usual, saved examples as second choice; after-transcription failure keeps the before result on screen; two live sessions per browser counted only on a successful before transcription (redo/silence/errors never count, after never blocked), localhost bypass and reset button in local test controls; privacy note updated with the scrambled visitor code.
- **Server checks before paid calls:** transcribe rejects Content-Length over 3 MB before reading and reads with a 3 MB stream cap, then WAV/mono/15 s; fix rejects bodies over 8 KB, then sentence ≤ 500 chars, ≤ 30 names, level. Order on both routes: size/format, visitor limit, low-credit check (transcribe), daily cap, paid call.
- **Tests (mocked, no credits):** `node scripts/test-limits.mjs` 74 passed; covers each limit, order of checks, 20 concurrent against limit 12, Redis down, low credits, credit-check failure, Fix it down, transcribe down, HMAC/IP-only visitor key, env prefix, missing secret or KV settings falling back to memory limits, FIX_DAILY=0, /api/health limits flag, and the journey with the first recording redone twice. Real Redis: `node scripts/test-redis.mjs` 9 passed, no ElevenLabs or Fireworks calls, test keys deleted.
- **Changed from plan:** Redis env names `KV_REST_API_*` as instructed; Redis-down fallback still enforces limits per server copy rather than allowing every request; `scripts/test-no-storage.mjs` now expects the credit-check call plus speech-to-text (2 ElevenLabs calls); missing `VISITOR_HASH_SECRET` or KV settings uses memory limits (never a built-in default secret); `/api/health` has `limits: true` only when the secret is set and Redis answers; `FIX_DAILY=0` really means zero.
- **About page privacy line:** "The code doesn't show your IP address, and it is deleted automatically." True because every Redis visitor key gets `PEXPIRE` of the 1-hour window; longest any visitor key is kept is 1 hour.

## Handoff (17 Dec 2026, credit protection pushed)

- **Done:** credit protection, shared Redis limits with env-prefixed keys, server checks before paid calls, low-credit check, saved-example and own-sentence fallbacks, two live sessions per browser, `/api/health` `limits` flag, privacy note, mocked + real-Redis tests, build passing, pushed to main.
- **Left (test by hand):**
  - Fix it off test: run locally with `FIX_DAILY=0 npm run dev` and check the "Suggestions are resting. Try your own simpler sentence." path (type own sentence, see lost words, record the after).
  - Live two-session test on the deployed site: two full journeys count, third new journey blocked with saved examples, redoing the first recording does not count, after recording never blocked.
  - iPhone Safari on the live page: record, hear beginner version, correct a word, play saved example after a tap.
  - 10 full demo runs in a row, every failure written down.
  - Loading states and error messages on every waiting step.
  - Confirm live `/api/health` shows `limits: true` after deploy.
- **Exact next step:** run the Fix it off local test (`FIX_DAILY=0 npm run dev`), then the live two-session and iPhone Safari tests.

## Out of scope

Dog mode (only if every ticket is done before the freeze), new features.
