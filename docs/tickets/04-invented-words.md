# 04 — Invented words

Status: todo
Time limit: 2 hours
Depends on: 03 (needs the lost-word list to test against)

Lost words in, checked replacements out. The model proposes; code checks every rule.

## Done when

50 test words produce replacements that pass every check: no real words, no rude words.

## Checklist (test by hand)

- [ ] The Fireworks named-model check passed in ticket 01 (or the `auto` fallback is active and logged)
- [ ] Same original word gets the same invented word at every level and on every replay
- [ ] Not a real word — checked against a full English dictionary, not only the learner list
- [ ] Not rude, and does not sound close to a rude word
- [ ] Same number of syllables and the same ending as the original (-s, -ed, -ing)
- [ ] Sounds like a possible English word and is easy to say
- [ ] 50 words produce no real or rude words

## Out of scope

Fix it, audio, blur, the web page.
