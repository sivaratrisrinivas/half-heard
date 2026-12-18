# 10 — Package

Status: in progress (18 Dec 2026: README rewritten for a judge; demo video, screenshots, description and submission still to do)
Time limit: Sunday (19–20 Dec). Submit by Sunday 20 Dec 2026, 10 PM IST. Deadline: Monday 21 Dec 2026, 10:29 AM IST.
Depends on: all previous tickets done, feature freeze passed

README, write-up, video, usage proof. Every submission item ready.

## Done when

Every item under "Submission needs" in BRIEF.md is ready, and the submission is sent.

## Checklist (test by hand)

- [ ] Public GitHub repository, started during 14–20 December, clean of keys and recordings
- [ ] Project description: 180 characters at most
- [x] README: project title + one-line description, user, problem, approach, key features (18 Dec 2026)
- [x] README: how-it-works / architecture diagram, getting-started steps, tech stack (18 Dec 2026)
- [x] README: CEFR-J credit and the Nexus log summary; limits stated openly ("simulates", never "exactly what they hear") (18 Dec 2026; also states what runs on Fireworks vs ElevenLabs, iPhone Safari untested, phrases and dog mode not built)
- [ ] Demo video: the app working with a real input, recorded with time to spare for a second take
- [ ] Demo video: real human voice only, no AI voiceover
- [ ] Demo video: how Nexus was used, and the line "My favorite feature about Fireworks Nexus is..." with a real example from this build
- [ ] Track (Indie), coding agent, and Nexus model option recorded
- [ ] Two redacted Nexus screenshots, sent privately: Analytics > Usage, and Savings
- [ ] Note on limits and on which AI tools helped
- [ ] `docs/nexus-log.md` complete: one row per session, real examples
- [ ] Submission sent early; then leave the code alone

## Demo candidate (17 Dec 2026)

Strong demo candidate for the video: "Srinivas is late to class because he has a stomach ache. He needs to go to the clinic and get a tablet." Lost words at Beginner: stomach (A2), ache (B1), clinic (B1), tablet (B1). (The lookup also marks the sentence-initial name "Srinivas" — known gap; see ticket 03 Handoff.)

## Notes (18 Dec 2026)

- `share-clip` merged into `main` (07c5b3f) and pushed; all tests and the build passed before push; live page and `/api/health` checked after deploy.
- README rewritten for a judge with two minutes: live link, screenshot, what it does and who it's for, how it works, Nexus use from `docs/nexus-log.md`, Fireworks vs ElevenLabs, known limits, how to run it, credits.
- iPhone Safari is still untested; phrases and dog mode are marked as not doing in tickets 08 and 09.
- Still to do: project description (≤180 chars), demo video (real human voice, Nexus line), two redacted Nexus screenshots, limits/AI tools note, submission.

## Out of scope

- Dog mode and phrases: not doing.
- New features, refactors, anything after the freeze except bug fixes.
