# 00 — Voice test

Status: todo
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
