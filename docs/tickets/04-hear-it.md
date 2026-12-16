# 04 — Hear it

Status: todo
Time limit: 6 hours
Depends on: 02 (rough flow), 03 (word levels)

The core of the product, with the rough edges replaced by the real pieces.

## Done when

A stranger records a sentence and hears the muffled beginner version of it, and the recording is not stored anywhere.

## Checklist (test by hand)

- [ ] Real word levels from ticket 03 are wired in; the lost words are no longer hardcoded
- [ ] Muffling follows the m-350 settings in BRIEF.md (Web Audio, 350 Hz, snapped edges, clamped windows, fades, loudness matched)
- [ ] Recording stops itself at 15 seconds, with a gentle "keep it to one instruction" note
- [ ] After recording, show the text and let the teacher tap a wrong word to correct it; the corrected word keeps the same timing
- [ ] Audio is held in server memory for one request only; it goes to Groq for transcription and nowhere else — not written to disk, not logged, no database
- [ ] Two live sessions per browser (count in localStorage), then a polite message
- [ ] Simple per-visitor limits on Groq and Fireworks calls, with a polite message
- [ ] Stranger test: someone other than Srinivas records a sentence and hears their muffled beginner version

## Out of scope

Level buttons, blur timing (ticket 05), Fix it, share clip, credit-floor checks.
