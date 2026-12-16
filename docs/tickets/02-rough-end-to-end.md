# 02 — Rough end-to-end

Status: todo
Time limit: 2 hours
Depends on: 01 (deployed page), 00 (cloned voice or chosen method)

A deliberately rough pass so the real effect can be heard on day one. Hardcoded values are fine; nothing here needs to be kept.

## Done when

You record the demo sentence in the browser and hear the beginner version in your own voice, with the four invented words written in by hand.

## Checklist (test by hand)

- [ ] The browser records audio and uploads it to the server
- [ ] Groq `whisper-large-v3-turbo` returns the sentence as text
- [ ] The four replacements are hardcoded: brask (grab), flimmers (scissors), troaler (drawer), plonded (dotted)
- [ ] ElevenLabs speaks the replaced sentence in the chosen voice
- [ ] The audio plays back, end to end, on the deployed page

## Out of scope

Real word levels, real invented words from a model, level buttons, blur timing, Fix it, share clip, error handling.
