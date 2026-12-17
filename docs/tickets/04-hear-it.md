# 04 — Hear it

Status: done (live tests passed 17 Dec 2026)
Time limit: 6 hours
Depends on: 02 (rough flow), 03 (word levels)

The core of the product, with the rough edges replaced by the real pieces.

## Done when

A stranger records a sentence and hears the muffled beginner version of it, and the recording is not stored anywhere.

## Checklist (test by hand)

- [x] Real word levels from ticket 03 are wired in; the lost words are no longer hardcoded
- [x] Muffling follows the m-350 settings in BRIEF.md (Web Audio, 350 Hz, Scribe edges ±30 ms clamped to neighbours, fades, loudness matched)
- [x] Recording stops itself at 15 seconds, with a gentle "keep it to one instruction" note
- [x] After recording, show the text and let the teacher tap a wrong word to correct it; the corrected word keeps the same timing
- [x] Audio is held in server memory for one request only; it goes to ElevenLabs Scribe for transcription and nowhere else — not written to disk, not logged, no database
- [ ] Two live sessions per browser (count in localStorage), then a polite message (moved to ticket 09)
- [ ] Simple per-visitor limits on ElevenLabs and Fireworks calls, with a polite message (moved to ticket 09)
- [x] Stranger test: someone other than Srinivas records a sentence and hears their muffled beginner version

## Out of scope

Level buttons, blur timing (ticket 05), Fix it, share clip, credit-floor checks.

## Session notes (17 Dec 2026)

- Tap to correct: transcript shows separate word buttons; tapping one opens an inline input; a corrected word keeps its old start/end, and two or more typed words split the old window evenly. Lost words and the muffled buffer recompute in the browser — no second Scribe call.
- Steps: ready, recording (live timer, 15 s limit, auto-stop + "Keep it to one instruction (15 seconds max)."), working, result (words, Play original, Play beginner, Record again).
- Friendly messages with the saved example offered: microphone blocked, no speech heard, recording too short (< 0.8 s), no internet, ElevenLabs failing, unreadable recording.
- Test-sentence dropdown shown only on localhost/127.0.0.1.
- Mobile: MediaRecorder picks WebM/Opus or MP4/AAC per browser; AudioContext created/resumed in the Record tap; recording trimmed to 15 s; `playsInline` on saved-example audio.
- "down" check: Scribe has jot 4.48–4.72 and down 4.80–5.04; the muffle window for jot is 4.45–4.75, so down's edges are not covered. No fix made.
- No server storage: removed the local-save hook from `app/api/transcribe/route.ts` (deleted `lib/local-save.mjs` and `scripts/test-local-save.mjs`); `node scripts/test-no-storage.mjs` passes (static API scan + mocked POST writes 0 files and logs 0 messages even with LOCAL_SAVE_DIR set and VERCEL unset).
- Not done yet: two live sessions per browser and per-visitor limits (left for ticket 09); the stranger test by Srinivas.

## Handoff (17 Dec 2026)

- **Done:** tap-to-correct (timing kept, or split evenly for two words; no extra Scribe call), clear steps with timer and 15 s auto-stop, friendly error messages with the saved example, localhost-only test dropdown, mobile recording formats and audio unlock, no server storage (`scripts/test-no-storage.mjs`), "down" edge check (not covered; no fix), Android Chrome phone test passed all five checks, and a stranger reached the muffled sound without help.
- **Left:** iPhone Safari has not been tested yet — added to ticket 09. Two live sessions per browser and per-visitor limits are in ticket 09.
- **Decisions made:** the transcribe route no longer writes anything even locally; the local-save hook and its test are deleted. The share clip moves after the new Design ticket (07), so Share clip is now 08, Polish and limits 09, Package 10.
- **Exact next step:** start ticket 05 (Levels and blur).
