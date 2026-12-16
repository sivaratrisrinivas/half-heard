# 08 — Polish and limits

Status: todo
Time limit: 4 hours
Depends on: all previous tickets

Loading states, error messages, per-visitor limits, privacy note, saved examples — everything that makes the demo survive strangers.

## Done when

The whole demo path runs 10 times in a row, with every failure written down.

## Checklist (test by hand)

- [ ] Loading states and error messages on every waiting step
- [ ] Simple per-visitor limits on Groq and Fireworks calls are enforced, with a polite message when hit
- [ ] Two live sessions per browser (count in localStorage), then a polite message
- [ ] The privacy note states exactly what happens to the recording: it goes to our server and to Groq only for transcription, is held in memory for one request only, and is never stored — never promise more than the code does
- [ ] Saved examples: the three sentences in BRIEF.md, pre-recorded and pre-muffled ahead of time, no API calls, labeled as saved examples
- [ ] Saved examples are the backup if live calls fail during judging
- [ ] Every saved-example fixed version passes the word-level check or shows a hint
- [ ] The CEFR-J credit is shown on the page
- [ ] The whole demo path runs 10 times; every failure is written down
- [ ] Fireworks still works after the Nexus pass ends: the pass lasts 7 days from 16 Dec 2026 (ends 23 Dec 2026), and judges may test the app later. Check `/api/health` and a Fix it call after it ends; if Fireworks stops working, switch to a working key or model, or make sure the saved examples cover it

## Notes

- One full session uses 2 transcriptions, so 100 a day is only about 50 sessions. Before launch, choose between a paid Groq plan and a second speech-to-text option. When the limit is reached, show the saved examples with a friendly message.

## Out of scope

Dog mode (only if every ticket is done before the freeze), new features.
