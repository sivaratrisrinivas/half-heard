# 06 — Fix it

Status: todo
Time limit: 4 hours
Depends on: 03 (the code check), 02 (the rough flow and Fireworks plumbing)

A simpler sentence with the same meaning, checked by code, with hints for words that must stay — then the teacher says it and hears it as a beginner.

## Done when

20 different sentences each give a fix that passes the word-level check, or a clear hint for a word that must stay. And you can record the fixed sentence and hear it muffled.

## Checklist (test by hand)

- [ ] The Fireworks model writes a simpler sentence with the same meaning (named model from ticket 01, or the logged `auto` fallback)
- [ ] Code checks every word in the fix against the chosen level
- [ ] If words are still too hard, those words are sent back and asked again, up to 3 tries
- [ ] A hard word that must stay gets a hint to show it with hands or an object ("Hold up the scissors.")
- [ ] A fix is never shown as "clear" if the code check failed
- [ ] The teacher records the fixed sentence in their own voice and hears it as a beginner; the words muffled are the ones actually said, even if they differ from the suggestion
- [ ] 20 different sentences each give a passing fix or a clear hint

## Out of scope

Share clip, dog mode, other languages.
