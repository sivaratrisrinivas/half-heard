# 03 — Word levels

Status: todo
Time limit: 2 hours
Depends on: nothing (pure code, no services)

Text in, lost words out, for all three levels. The CEFR-J list decides; nothing else.

## Done when

All test cases in BRIEF.md pass, and the three saved-example sentences produce their expected lost words at each level.

## Checklist (test by hand)

- [ ] Beginner = A1, Elementary = A2, Intermediate = B1; a word is lost if its level is above the chosen level
- [ ] Base forms are compared as well as written forms ("dotted", "ends"); the lowest level found wins
- [ ] Headwords split by `/` are split
- [ ] Names and numbers are never lost
- [ ] A word missing from the list counts as lost ("worksheet" stays lost)
- [ ] The allow-list is empty
- [ ] All four test cases in BRIEF.md pass
- [ ] The three saved-example sentences (skim/gist, swap worksheets, scissors) each produce the expected lost words at each level — record the expected values here when verified

## Out of scope

Invented words, audio, Fix it, multi-word expressions ("hand in" is a known gap; say so in Limits).
