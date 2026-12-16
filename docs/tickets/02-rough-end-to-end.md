# 02 — Rough end-to-end

Status: todo
Time limit: 2 hours
Depends on: 01 (deployed page)

A deliberately rough pass so the real effect can be heard on day one. Hardcoded values are fine; nothing here needs to be kept.

## Done when

You record the demo sentence in the browser, see the text, and hear the beginner version — your own recording with the four lost words muffled. And the word-edge test passes: at least 8 of 10 sentences through real Groq calls have no clear leftover of a lost word and no damage to the words beside it.

## Checklist (test by hand)

- [ ] The browser records audio and sends it to the server
- [ ] Groq `whisper-large-v3-turbo` returns the sentence as text with word timings
- [ ] Word edges are snapped to quiet points (quietest ~10 ms frame within about ±120 ms of the model boundary)
- [ ] The four lost words are hardcoded: grab, scissors, drawer, dotted
- [ ] The browser muffles them with Web Audio using the m-350 settings: 8th-order Butterworth low-pass, 350 Hz, ~50 ms windows clamped so neighbours are not covered, ~40 ms fades, loudness matched
- [ ] The muffled beginner version plays end to end, on the deployed page
- [ ] Word-edge test: 10 different sentences through the real Groq call, each checked by ear — pass is at least 8 of 10 with no clear leftover of a lost word and no damage to the words beside it; write the results here

## Notes

- Groq returned `x-ratelimit-limit-requests: 100` with a reset of `14m24s`. That looks like 100 requests a day, refilled one at a time. Confirm it on the Groq limits page.
- Save each transcription from the 10-sentence test to a Git-ignored file (for example under `.voice-test/`), so we don't use up requests by repeating them.

## Out of scope

Real word levels, level buttons, blur timing, Fix it, share clip, error handling.
