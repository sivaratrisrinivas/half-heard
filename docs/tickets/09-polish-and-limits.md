# 09 — Polish and limits

Status: todo
Time limit: 4 hours
Depends on: all previous tickets

Loading states, error messages, cost caps, cleanup, privacy note, saved examples — everything that makes the demo survive strangers.

## Done when

The whole demo path runs 10 times in a row, with every failure written down.

## Checklist (test by hand)

- [ ] Loading states and error messages on every waiting step
- [ ] The server checks remaining ElevenLabs credits before each session; below 10,000, the page offers saved examples only
- [ ] At most 8 voices at once, with a polite refusal when full
- [ ] Two live sessions per browser (count in localStorage), then a polite message
- [ ] A cleanup job runs at least once a day, deleting `hh-temp` voices older than 30 minutes
- [ ] The privacy note states exactly what is deleted and when — never faster than the code really does
- [ ] Saved examples: the three sentences in BRIEF.md, the full path pre-rendered in Srinivas's voice, no API calls, labeled as saved examples
- [ ] Saved examples are the backup if live calls fail during judging
- [ ] Every saved-example fixed version passes the word-level check or shows a hint
- [ ] The CEFR-J credit is shown on the page
- [ ] The whole demo path runs 10 times; every failure is written down

## Out of scope

Dog mode (only if every ticket is done before the freeze), new features.
