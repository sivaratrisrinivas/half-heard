# 08 — Polish and limits

Status: todo
Time limit: 4 hours
Depends on: all previous tickets

Loading states, error messages, per-visitor limits, privacy note, saved examples — everything that makes the demo survive strangers.

## Done when

The whole demo path runs 10 times in a row, with every failure written down.

## Checklist (test by hand)

- [ ] Loading states and error messages on every waiting step
- [ ] iPhone Safari tested on the live page: record, hear the beginner version, correct a word, and play the saved example after a tap (Android Chrome passed 17 Dec 2026)
- [ ] Simple per-visitor limits on ElevenLabs and Fireworks calls are enforced, with a polite message when hit
- [ ] Two live sessions per browser (count in localStorage), then a polite message
- [ ] The privacy note states exactly what happens to the recording: it goes to our server and to ElevenLabs to be turned into text, is held in memory for one request only, and is never stored by us — never promise more than the code does. ElevenLabs does not publish a fixed deletion time for speech-to-text audio, and zero-retention mode is enterprise-only (checked 16 Dec 2026), so the note must not promise deletion times or "never stored" on their side
- [ ] Saved examples: the three sentences in BRIEF.md, pre-recorded and pre-muffled ahead of time, no API calls, labeled as saved examples
- [ ] Saved examples are the backup if live calls fail during judging
- [ ] Every saved-example fixed version passes the word-level check or shows a hint
- [ ] The CEFR-J credit is shown on the page
- [ ] The whole demo path runs 10 times; every failure is written down
- [ ] Fireworks still works after the Nexus pass ends: the pass lasts 7 days from 16 Dec 2026 (ends 23 Dec 2026), and judges may test the app later. Check `/api/health` and a Fix it call after it ends; if Fireworks stops working, switch to a working key or model, or make sure the saved examples cover it

## Notes

- ElevenLabs credit check (16 Dec 2026, Starter plan): 40,000 credits a month, 10,257 used, so about 90 minutes of Scribe left this month at 330 credits a minute; resets 9 Jan 2027. A full demo session uses 2 transcriptions of ~15 s, about 165 credits, so ~360 sessions a month at this rate. Before launch: check the balance on the ElevenLabs dashboard (`/v1/user/subscription`), and when credits run out show the saved examples with a friendly message. Training use of uploaded content can be opted out in the account's "Data use" menu — decide whether to say anything about that on the page.

## Out of scope

Dog mode (only if every ticket is done before the freeze), new features.
