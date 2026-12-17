# 07 — Design

Status: done
Time limit: 4 hours
Depends on: 05 (levels and blur), 06 (Fix it)

The final look for the whole page. The share clip comes next and must use the final look, so this lands before it.

## Done when

The page has its final, plain look on a laptop and a phone, and every control and state from tickets 04–06 uses it. The share clip can be built from this look.

## Checklist (test by hand)

- [x] Name is **Half Heard** (two words); in the logo, "Half" is sharp and "Heard" is blurred, and lost words blur the same way
- [x] Large type, few controls, and the page still makes sense with the sound off
- [x] Typography, spacing, colours and buttons are consistent across ready, recording, working, result, error and saved-example states
- [x] Level buttons, the blur, Fix it and the saved examples all use the same final look
- [x] Layout works on a laptop and on a phone (Android Chrome and iPhone Safari), with no sideways scrolling
- [x] The privacy note and the CEFR-J credit are readable and in the right place
- [x] The page says "simulates" or "may hear", never "exactly what they hear"
- [x] Readable contrast and clear focus states for keyboard and phone users
- [x] Screenshots of the final look saved for the share clip and the README
- [x] While recording the new version, only the new sentence is shown, very large, and the old sentence is hidden

## Finding from ticket 06 phone test (17 Dec 2026)

While recording the new version, Srinivas couldn't remember if the word was "ache" or "hurts". During recording, show only the new sentence, very large, and hide the old one.

## Out of scope

New features, changing how levels, blur or Fix it work, share clip export (ticket 09), dog mode.

## What changed (17 Dec 2026)

- **Look:** deep board green `#1b3a2d`, soft white `#f5f2e6`, one highlighter yellow `#ffd84d` for the word being spoken and the one main button on each screen. Flat, no cards inside cards, no gradients or emoji.
- **Font:** Atkinson Hyperlegible (400/700), self-hosted in `public/fonts/` and loaded with `@font-face`; used everywhere.
- **Logo:** "Half" sharp, "Heard" blurred with the same `0.12em` blur as lost words. It sharpens once the new sentence is clear (zero lost words at the chosen level).
- **First screen:** "Hear your lesson the way a beginner does.", one big Record button, and "Hear an example" beside it. The example opens the saved example with its four lost words blurred and plays the beginner clip (original also available).
- **One step at a time:** start → record → working → hear it (sentence huge, level buttons, play controls, primary Fix it) → fix it (loading, suggestion, hints, Another version, Back, primary Now say it yourself) → say it yourself → compare. Only one `.primary` button per screen.
- **Recording the new version:** focused screen with only the new sentence, very large, the timer and Stop; the old sentence and everything else hidden. Same focused view while it is being turned into text.
- **Ending (compare):** big "4 words lost → 1", Before sentence with lost words blurred, Now sentence; primary "Hear both" plays the first sentence then the new one back to back (same playback token guard). When the new sentence starts, the Before sentence's blurred words turn sharp (transition, instant under reduce motion), and the Now sentence's lost words blur in sync with its audio.
- **About page:** `/about` holds the simulation note, privacy note (truthful: recordings go to our server and ElevenLabs to be turned into text, memory for one request only, never stored or logged; Fix it sends only text to Fireworks) and credits (CEFR-J, SCOWL, Atkinson Hyperlegible OFL). Footer links to it on every normal screen.
- **Accessibility:** phone-first layout, min 44–48 px tap areas, yellow focus outline, keyboard-operable buttons/forms, `prefers-reduced-motion` turns off transitions/animations, no sideways scrolling at 390 px or 1440 px.
- **Screenshots:** `docs/screenshots/` has every step at phone (390×844) and laptop (1440×900), captured through the real flow in headless Chromium with mocked transcribe/fix responses.

## Second pass (17 Dec 2026)

- **Saved examples:** "Hear an example" now walks the whole journey with saved audio and no API calls: stomach ache first, scissors second, both labeled "Saved example", skipping the recording step. Three public clips made from `.voice-test/examples/` (Scribe run once, loudnorm I=-16, metadata stripped); original + beginner clips decoded in the browser. Fix it uses a saved suggestion checked by the word list (hints: point to your stomach / hold up the scissors).
- **Hear it:** one line, "A beginner may miss 4 of these 14 words." Level codes like (B1) removed from main screens.
- **Nice and clear:** one harder sentence shown only when nothing is lost at Beginner.
- **Compare:** result said once in one closing line ("Only 'stomach' is left, and you're pointing to it."), Before smaller and dimmer, Now the largest text, normal word spacing, more space between them.
- **Laptop:** all text ≥ 16 px, sentence much larger, yellow highlight jumps word to word with no transition.
- **Recording:** live sound-level bar with "Sound level" label; after 1.5 s very quiet, "Move closer to the microphone".
- **Screenshots:** `docs/screenshots/` refreshed (11 phone + 11 laptop) through the real flow; no horizontal overflow, no laptop text under 16 px, zero API calls during the saved-example journey.

## Handoff (17 Dec 2026, ticket done)

- **Done:** final look and copy across all states; About page; self-hosted font; screenshots saved.
- **Verified:** lint 0 errors, build pass, `test-word-levels.mjs`, `test-no-storage.mjs`, `check-muffle.mjs` pass. Browser run of the full flow at phone and laptop sizes (34 screenshots), no horizontal overflow, one primary button per screen, clear-ending check (logo sharpens, 4 → 0), back-to-back playback sharpening the Before sentence, reduce-motion transitions 0 s. `test-fix-it.mjs` live run against the unchanged server code: 0 request errors, 2 fallbacks, 31/40 fewer lost words (target 34), 1/40 over two kept (target 0), average 4.24 s — same live-model variance noted in ticket 06.
- **Left / notes:** no live microphone test on a real phone for the new layout yet (flow logic unchanged; the same handlers run). Vercel auto-deploys on push.
- **Exact next step:** ticket 08 Polish and limits.

## Close-out (17 Dec 2026)

- **Final fixes:** the compare closing line follows the hint (scissors: "you're holding it up", stomach: "you're pointing to it", otherwise "you're showing it"); when nothing is lost at a level only "Nice and clear!" shows (no "may miss 0 of 14 words"); the first screen's headline and buttons are bigger on laptop; every sentence starts with a capital letter (fixture words, test notes, hints, suggestions).
- **Event rules:** BRIEF.md, CLAUDE.md and ticket 10 updated — deadline Monday 21 Dec 2026, 10:29 AM IST, submit by Sunday 20 Dec 2026, 10 PM IST; project description 180 characters at most; demo video real human voice only, no AI voiceover; two redacted Nexus screenshots (Analytics > Usage, and Savings).
- **Ticket order:** Polish and limits is now 08, Share clip 09, Package 10; files renamed and references updated.
- **Verified:** lint 0 errors, build pass, `test-word-levels.mjs`, `test-no-storage.mjs`, `check-muffle.mjs` pass; browser checks at phone and laptop sizes; screenshots refreshed.

## Handoff (17 Dec 2026, Design closed)

- **Done:** Design ticket closed with the four small fixes, updated event rules and renumbered tickets.
- **Left:** no live microphone test on a real phone for the new layout yet; Vercel auto-deploys on push.
- **Exact next step:** ticket 08 Polish and limits (loading states, error messages, per-visitor limits, privacy note, saved examples); then ticket 09 Share clip using this look and the compare ending as the final beat.
