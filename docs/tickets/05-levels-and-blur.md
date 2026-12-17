# 05 — Levels and blur

Status: done (17 Dec 2026)
Time limit: 2 hours
Depends on: 04 (the core flow works)

Three level buttons, and lost words blurring in time with the audio.

## Done when

You can switch between all three levels on a recorded sentence, the blur follows the audio, and switching levels never replays stale audio.

## Checklist (test by hand)

- [x] Beginner, Elementary and Intermediate buttons work on a recorded sentence
- [x] If no words are lost at a level, the original recording plays untouched — no new API call
- [x] Muffling happens in the browser, so switching levels is instant; the Beginner version needs no extra API call
- [x] Lost words blur in time with the audio, using the Scribe word timings (edges ±30 ms, clamped to neighbours)
- [x] Switching levels never replays stale audio
- [x] The blur matches the logo: "Half" sharp, "Heard" blurred

## Out of scope

Fix it, share clip, saved-example flows (ticket 09).

## Session notes (17 Dec 2026)

- Level buttons: Beginner (chosen first), Elementary, Intermediate as an `aria-pressed` group. Every level's buffer is built in the browser from the cached mono and 350 Hz-filtered recording — no ElevenLabs call on any switch. Switching stops any playback, recomputes, and plays the new version from the start. Nothing lost at a level → original untouched, "Nice and clear! Nothing is muffled at this level."
- Blur in time: a rAF loop reads `AudioContext.currentTime`; the word being spoken is marked (black border + bold), and each lost word blurs from its Scribe start minus the 30 ms pad (the same edge the muffle uses). When playback stops, lost words are readable again but still marked (underline + border). Words that came back at a higher level get a dashed border plus the text line "Back at this level: …", so nothing rides on blur or colour alone. Screen-reader text is unchanged (words stay buttons with their text); reduce-motion turns off the only transition.
- Race guard: module-scope playback token; every play/stop bumps it, and the rAF loop, `onended` and the post-`await resume()` check ignore older tokens. Saving a word correction or tapping Record again stops playback first.
- Localhost-only test mode (checkbox, `lib/local-fixture.ts`): "Use the saved example as the recording" feeds the saved-example audio + its timings through the same pipeline, no mic and no API call. Used for the race tests below; never active in production (`isLocal` + localStorage flag).
- Tested in headless Chrome against the production build (scratchpad Puppeteer script, 34 checks, all passed), counting live `AudioBufferSourceNode`s on the page: level switches (Beginner loses grab/scissors/drawer/dotted; Elementary loses grab/dotted, scissors+drawer marked back; Intermediate nothing lost, original plays, Nice and clear), blur timing, readable-after-stop, rapid switching mid-play, double play, correcting a word while playing (playback stops, words recompute), Record again while playing — max 1 live source in every case, zero `/api/` requests in fixture mode. Also `test-word-levels.mjs`, `test-no-storage.mjs`, lint (0 errors), build.
- Not done / not tested: real-microphone live check on a phone (fixture mode bypasses MediaRecorder and the transcribe call); ticket left in progress for Srinivas's hand test.

## Session notes 2 (17 Dec 2026, close-out)

- Phone hand test (Srinivas, real microphone): blur, levels and fast switching passed.
- Sentence-start names: a word at the start of a sentence that is in neither the CEFR-J list nor the English word list is treated as a name and never lost. English word list: `lib/english-words.mjs`, 37,579 lowercase words from SCOWL (Hunspell en_US + en_GB-ise 2026.02.25, permissive licence, credit in file header, page footer and README), loaded lazily as its own 339 KB chunk when recording starts — not in the initial page scripts. Inflections resolve through base forms (Worksheets stays lost). Checks: Srinivas, Ravi, Priya, Aisha, Wei never lost; Worksheet, Skim, Jot, Swap, Erase stay lost at Beginner; demo candidate now loses exactly stomach, ache, clinic, tablet.
- Tap a word → edit box now offers "This is a name" (marks `name: true`, never lost at any level; tapping again offers "Not a name"), shows "Did we mishear you? Fix the text here. Your recording stays the same." and a small "Said it differently? Record again" button.
- Tests: `test-word-levels.mjs` 37 checks pass (14 new name/word cases); 30-sentence table unchanged (0 rows changed — the only sentence-start name there, "Ravi, please…", already had a comma); `test-no-storage.mjs` pass; lint 0 errors; build pass; headless-Chrome suite extended to 44 checks (all pass), including lazy word-list load, "This is a name"/"Not a name", edit-box copy, Record again from the edit box, and the four race cases (max 1 live audio source).
- BRIEF.md and README updated (name rule, SCOWL credit); demo-candidate note in BRIEF updated (gap closed).

## Handoff (17 Dec 2026)

- **Done:** ticket 05 complete — level buttons, audio-synced blur and speaking highlight, returned-word marking, race-safe playback, localhost fixture mode, sentence-start name rule with lazy SCOWL word list, "This is a name"/"Not a name", edit-box explanation and "Said it differently? Record again". All tests pass; phone hand test passed.
- **Left:** nothing in ticket 05. Next ticket is 06 (Fix it) — 4 h limit.
- **Decisions made:** sentence-start name rule = not in CEFR-J and not in SCOWL English list (lowercase entries only, so names like Aisha/Wei are not in it); teacher can override with "This is a name"; correcting text never changes the audio (the recording stays the same, and the page now says so); the localhost fixture mode stays for testing.
- **Exact next step:** start ticket 06 (Fix it) in a new session; read BRIEF.md Fix it section and ticket 06.
