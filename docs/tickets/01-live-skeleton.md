# 01 — Live skeleton

Status: todo
Time limit: 2 hours
Depends on: 00 (a recording from the voice test can serve as the first example audio)

## Done when

The public link works on a phone. An empty page is deployed, keys are on the server, and one saved example plays with no API calls.

## Checklist (test by hand)

- [ ] Next.js + TypeScript app created and deployed to Vercel
- [ ] 15-minute key check: each key (Groq, Fireworks, ElevenLabs) works; note each provider's rate limits and what an error response looks like
- [ ] Fireworks named-model check: confirm the key can call `deepseek-v4p1-flash-1214` on the platform API. If it returns 403, switch to `auto`, restricted to open models, and log which model answered
- [ ] Keys (Fireworks, Groq, ElevenLabs) set only in Vercel environment variables
- [ ] `.env` files exist only locally, and are in `.gitignore`; nothing key-like is committed
- [ ] The page shows the name, the **Record** button, and the line "Say something you would tell your class."
- [ ] One saved example plays over the public link on a phone, with no API calls

## Out of scope

Recording, transcription, word levels, level buttons, blur, Fix it, share.
