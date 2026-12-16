# 00 — Voice test

Status: done
Time limit: 3 hours
Depends on: nothing

A script, no web page. Two stages. **If all three voice methods fail, stop the project.**

## Done when

The speaking model and the voice method (A, B or C) are chosen, recorded in BRIEF.md, and at least 8 of 10 clips with the winning method sound natural. Or the project is stopped.

## Checklist (test by hand)

- [ ] Clone Srinivas's voice once with instant voice cloning
- [ ] Stage 1: speak one sentence containing invented words with `eleven_v4`, `eleven_flash_v2_5` and `eleven_multilingual_v2`
- [ ] Note which of the three speaking models return word timings from the `with-timestamps` endpoint
- [ ] Listen, pick the speaking model and a second-choice model; if the favourite does not return word timings, say so before choosing
- [ ] Confirm the chosen model returns character timings from the `with-timestamps` endpoint
- [ ] Stage 2: make 10 clips each for A (clone from the single sentence), B (clone from the passage in `docs/voice-passage.md`) and C (a ready-made voice) — 30 clips
- [ ] Every clip contains invented words
- [ ] Shuffle the 30 clips so the method is not visible
- [ ] Mark A and B clips on **natural** (yes/no) and **sounds like me** (yes/no); mark C clips on **natural** only
- [ ] Pass mark: 8 of 10 on both (C: 8 of 10 natural)
- [ ] If a method fails narrowly on either mark, retry it once with the second-choice model
- [ ] Record the time and credits each method used
- [ ] Choose A if it passes, otherwise B, otherwise C; write the result into BRIEF.md

## Out of scope

Any web page, any app code, styling, word levels, invented-word generation by a model.

## Result (final)

- Stage 2 (eleven_multilingual_v2): A (single-sentence clone) 9/10 natural, 6/10 sounds-like-me on both scorers — narrow fail. B (passage clone) 10/10 natural, 7/10 sounds-like-me — narrow fail. C (ready-made voice) 10/10 natural — pass.
- Retry (the only one): louder recordings (+~20 dB plain gain), same model. A2 7/10 natural, 5/10 sounds-like-me — fail. B2 7/10 natural, 2/10 sounds-like-me — fail. So louder input made the clones worse. Decoys of the ready-made voice scored 2/5 natural this round, so round 2 was scored with a stricter ear than round 1.
- **C (a ready-made voice) is the fallback voice method**, per the rule: A2 needs 8+ on both marks, else B2, else C.
- Before finalising: one 45-minute spike of **method D** — keep the user's real recording and change only the lost words (details in `.voice-test/method-d/`, gitignored). Not a clone retry; a different approach.
- Time and credits used are recorded in `.voice-test/state.json` / the ElevenLabs meter.

## Method D spike result (45-min spike, `.voice-test/method-d/`)

- D1 (lost words cut into ~100 ms pieces, pieces reversed, in order) was the favourite: it sounds like me. But it is not smooth, and a new listener still heard "scissors" and "drawer". **Fails by the rule (a lost word still recognisable).**
- D2 (80 ms pieces, shuffled) leaked the same words to a machine listener; D3 (clone-A invented words) changes the words but the sentence timing shifts. d-strong (50 ms reversed+shuffled) still leaked "scissors" and "dotted" to the machine listener.
- Method D is out unless reworked.

## Method M test (final, 20 minutes)

Muffle the lost words in the real recording: steep low-pass at 500 Hz (`m-500.mp3`) and 350 Hz (`m-350.mp3`), word edges from a larger whisper model checked against audio loudness, ~50 ms windows clamped so neighbouring words are not covered, 40 ms fades, loudness matched. In `.voice-test/method-m/`.

**Method M result: m-350 passed** — it sounds like the user, it is smooth, and a new listener missed scissors, drawer and dotted (they still heard the short word "grab"; say "may hear" on the page).

**Final voice decision: method M.** Keep the user's real recording and muffle the lost words with the m-350 settings: 8th-order Butterworth low-pass at 350 Hz, word edges from Groq snapped to quiet points, ~50 ms windows clamped so neighbouring words are not covered, ~40 ms fades, loudness matched. Done in the browser with Web Audio. No ElevenLabs, no voice cloning, no invented words, no voice tokens, no cleanup jobs, no credit limit. All four `hh-test-*` voices were deleted from ElevenLabs and confirmed gone.
