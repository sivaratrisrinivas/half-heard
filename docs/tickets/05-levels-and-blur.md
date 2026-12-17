# 05 — Levels and blur

Status: in progress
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

## Session notes (17 Dec 2026)

- Level buttons: Beginner (chosen first), Elementary, Intermediate as an `aria-pressed` group. Every level's buffer is built in the browser from the cached mono and 350 Hz-filtered recording — no ElevenLabs call on any switch. Switching stops any playback, recomputes, and plays the new version from the start. Nothing lost at a level → original untouched, "Nice and clear! Nothing is muffled at this level."
- Blur in time: a rAF loop reads `AudioContext.currentTime`; the word being spoken is marked (black border + bold), and each lost word blurs from its Scribe start minus the 30 ms pad (the same edge the muffle uses). When playback stops, lost words are readable again but still marked (underline + border). Words that came back at a higher level get a dashed border plus the text line "Back at this level: …", so nothing rides on blur or colour alone. Screen-reader text is unchanged (words stay buttons with their text); reduce-motion turns off the only transition.
- Race guard: module-scope playback token; every play/stop bumps it, and the rAF loop, `onended` and the post-`await resume()` check ignore older tokens. Saving a word correction or tapping Record again stops playback first.
- Localhost-only test mode (checkbox, `lib/local-fixture.ts`): "Use the saved example as the recording" feeds the saved-example audio + its timings through the same pipeline, no mic and no API call. Used for the race tests below; never active in production (`isLocal` + localStorage flag).
- Tested in headless Chrome against the production build (scratchpad Puppeteer script, 34 checks, all passed), counting live `AudioBufferSourceNode`s on the page: level switches (Beginner loses grab/scissors/drawer/dotted; Elementary loses grab/dotted, scissors+drawer marked back; Intermediate nothing lost, original plays, Nice and clear), blur timing, readable-after-stop, rapid switching mid-play, double play, correcting a word while playing (playback stops, words recompute), Record again while playing — max 1 live source in every case, zero `/api/` requests in fixture mode. Also `test-word-levels.mjs`, `test-no-storage.mjs`, lint (0 errors), build.
- Not done / not tested: real-microphone live check on a phone (fixture mode bypasses MediaRecorder and the transcribe call); ticket left in progress for Srinivas's hand test.
