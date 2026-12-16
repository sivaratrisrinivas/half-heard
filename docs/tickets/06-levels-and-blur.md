# 06 — Levels and blur

Status: todo
Time limit: 2 hours
Depends on: 05 (the core flow works)

Three level buttons, and lost words blurring in time with the audio.

## Done when

You can switch between all three levels on a recorded sentence, the blur follows the audio, and switching levels never replays stale audio.

## Checklist (test by hand)

- [ ] Beginner, Elementary and Intermediate buttons work on a recorded sentence
- [ ] If no words are lost at a level, the original recording plays — no new API call
- [ ] The Beginner version is made right after transcription; Elementary is made in the background while listening; Intermediate is made on demand
- [ ] Lost words blur in time with the audio, using character timings from the `with-timestamps` endpoint
- [ ] Switching levels never replays stale audio
- [ ] The blur matches the logo: "Half" sharp, "Heard" blurred

## Out of scope

Fix it, share clip, saved-example flows (ticket 09).
