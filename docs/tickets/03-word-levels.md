# 03 — Word levels

Status: done (live tests passed 17 Dec 2026)
Time limit: 2 hours
Depends on: nothing (pure code, no services)

Text in, lost words out, for all three levels. The CEFR-J list decides; nothing else.

## Done when

All test cases in BRIEF.md pass, and the three saved-example sentences produce their expected lost words at each level.

## Checklist (test by hand)

- [x] Beginner = A1, Elementary = A2, Intermediate = B1; a word is lost if its level is above the chosen level (verified by `node scripts/test-word-levels.mjs`)
- [x] Base forms are compared as well as written forms ("dotted", "ends"); the lowest level found wins
- [x] Headwords split by `/` are split
- [x] Names and numbers are never lost
- [x] A word missing from the list counts as lost ("worksheet" stays lost)
- [x] The allow-list is no longer empty (updated 16 Dec 2026, see below and BRIEF.md)
- [x] All four test cases in BRIEF.md pass (the three sentences in the BRIEF table, at all three levels: `Could you grab...` loses grab/scissors/drawer/dotted at Beginner, grab/dotted at Elementary, nothing at Intermediate; `Take the scissors...` loses scissors only at Beginner; `Hand in your worksheet...` loses worksheet at every level)
- [x] The three saved-example sentences (skim/gist, swap worksheets, scissors) each produce the expected lost words at each level — expected values below

## Saved-example expected values (verified by `node scripts/test-word-levels.mjs`, 16 Dec 2026)

| Sentence | Beginner | Elementary | Intermediate |
|---|---|---|---|
| Could you grab the scissors from the drawer and cut along the dotted line? | grab (B1), scissors (A2), drawer (A2), dotted (B1, base "dot") | grab (B1), dotted (B1) | nothing |
| Skim the passage, then jot down the gist in your own words. | skim (B2), passage (A2), jot (not in list), gist (not in list) | skim (B2), jot, gist | skim (B2), jot, gist |
| Swap worksheets with your neighbour and underline anything that looks odd. | swap (not in list), worksheets (not in list), odd (B2) | swap, worksheets, odd | swap, worksheets, odd |

Note: the ticket 02 handwritten list marked "neighbour" and "underline" as lost; the CEFR-J list has neighbour/neighbor at A1 and underline at A1 (its lowest entry), so they are not lost. The ticket 02 handwritten lists also had "pass" as lost — it is A2.

## Implementation (16 Dec 2026)

- `lib/word-levels.mjs`: CEFR-J Vocabulary Profile 1.5 bundled as four word sets (A1/A2/B1/B2, 6,858 words after splitting `/` headwords, dropping multiword entries and the clitics `'m`/`'re`/`'s`), plus `lostWordsAtLevel(words, learnerLevel)`. Lookup order: allow-list → written form (lowest level if several) → contraction expansion → British/American spelling variants → inflectional base forms (-s/-es/-ies/-ed/-ing with undoubling and e-restore, plus a small irregular map: went→go, children→child...). Derivational endings (-er, -ly) are never stripped, so drawer never becomes draw. Names (capitalized, not sentence-initial, not in the list; and a missing word at the start of a sentence followed directly by a comma — a vocative like "Ravi, please...") and numbers (any digit) are never lost. A word missing from the list counts as lost. `cannot` is treated as can + not.
- Allow-list (modern words the 2018-era list gets wrong, per the 30-sentence test; also in BRIEF.md): laptop (B2 in the list), app (missing), website (A2), online (A2), wifi (missing); plurals resolve through base forms. email, internet and okay are already A1, so not added. worksheet, erase and everything else stay unlisted.
- The app uses this for Beginner (`app/page.tsx`); the level buttons come in ticket 05. The handwritten `lostWords` lists are removed from `lib/test-sentences.ts` (the dropdown stays for picking a recording name).
- Nothing lost at Beginner: the page plays nothing muffled, shows "A beginner should catch every word. Nice and clear!" with "Try a harder one:" and the three saved examples as suggestions; the Play beginner button plays the original untouched (BRIEF playback rule).
- `scripts/test-word-levels.mjs`: BRIEF cases, rule probes, saved examples, the 30 classroom sentences and the Beginner share.
- Credit added to the page footer and README.

## Known gaps (honest, not fixed)

- A name at the very start of a sentence with no comma right after it still cannot be told from a word and is looked up like any word; a vocative ("Ravi, please...") is now caught by the comma rule.
- Multiword expressions are out of scope per BRIEF ("hand in"): the components are looked up separately.
- A name in the possessive at the start of a sentence ("Maria's book...") behaves the same way.

## Live tests (17 Dec 2026)

Srinivas tested the deployed page: all three live tests passed. Ticket 03 marked done.

## Handoff (17 Dec 2026)

- **Done:** CEFR-J 1.5 lookup in `lib/word-levels.mjs` (allow-list: laptop, app, website, online, wifi; vocative name rule; names and numbers never lost; missing = lost); wired into `app/page.tsx` at Beginner, with the nothing-lost message and the three saved-example suggestions; handwritten lists removed from `lib/test-sentences.ts`; credit in file, page footer and README; `scripts/test-word-levels.mjs` passes (BRIEF cases, probes, saved examples, 30 classroom sentences); build passes; committed and pushed as "Look up word levels" (df84295); live at https://half-heard.vercel.app.
- **Decisions made:** allow-list only for modern words the list gets wrong (BRIEF.md updated); a missing sentence-start word followed by a comma is a vocative name; nothing-lost plays no muffled version and suggests the three saved examples; Beginner share on the 30-sentence run is 13/206 = 6.3%.
- **Left (not in this ticket):** level buttons for Elementary/Intermediate come in ticket 05; Fix it in ticket 06; a name at sentence start with no comma after it still counts as lost (documented gap; affects the "Srinivas is late..." demo candidate — see BRIEF.md).
- **Exact next step:** start ticket 04 (Hear it) in a fresh session. Note its checklist text predates the ticket 02 decisions: speech-to-text is ElevenLabs Scribe `scribe_v3` (not Groq), and the edge rule is Scribe's own start/end ±30 ms clamped to neighbours (not snapped) — the real word levels from this ticket are already wired in.

## Out of scope

Audio, muffling, Fix it, multi-word expressions ("hand in" is a known gap; say so in Limits).
