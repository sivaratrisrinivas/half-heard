# 07 — Fix it

Status: todo
Time limit: 4 hours
Depends on: 03 (the code check), 04 (the model plumbing)

A simpler sentence with the same meaning, checked by code, with hints for words that must stay.

## Done when

20 different sentences each give a fix that passes the word-level check, or a clear hint for a word that must stay.

## Checklist (test by hand)

- [ ] The model writes a simpler sentence with the same meaning
- [ ] Code checks every word in the fix against the chosen level
- [ ] If words are still too hard, those words are sent back and asked again, up to 3 tries
- [ ] A hard word that must stay gets a hint to show it with hands or an object ("Hold up the scissors.")
- [ ] A fix is never shown as "clear" if the code check failed
- [ ] The fixed line can be played as a beginner (only "scissors" still lost, for the demo sentence)
- [ ] 20 different sentences each give a passing fix or a clear hint

## Out of scope

Share clip, dog mode, other languages.
