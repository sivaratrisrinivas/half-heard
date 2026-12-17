# 05 — Levels and blur

Status: todo
Time limit: 2 hours
Depends on: 04 (the core flow works)

Three level buttons, and lost words blurring in time with the audio.

## Done when

You can switch between all three levels on a recorded sentence, the blur follows the audio, and switching levels never replays stale audio.

## Checklist (test by hand)

- [ ] Beginner, Elementary and Intermediate buttons work on a recorded sentence
- [ ] If no words are lost at a level, the original recording plays untouched — no new API call
- [ ] Muffling happens in the browser, so switching levels is instant; the Beginner version needs no extra API call
- [ ] Lost words blur in time with the audio, using the Groq word timings (snapped edges)
- [ ] Switching levels never replays stale audio
- [ ] The blur matches the logo: "Half" sharp, "Heard" blurred

## Out of scope

Fix it, share clip, saved-example flows (ticket 09).
