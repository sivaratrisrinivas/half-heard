# 01 — Live skeleton

Status: done
Time limit: 2 hours
Depends on: 00 (recordings from the voice test can serve as the first saved-example audio)

## Done when

The public link works on a phone. An empty page is deployed, keys are on the server, and one saved example plays with no API calls.

## Checklist (test by hand)

- [x] Next.js + TypeScript app created and deployed to Vercel
- [x] 15-minute key check: each key (Groq, Fireworks) works; note each provider's rate limits and what an error response looks like
- [x] Fireworks named-model check: confirm the key can call `deepseek-v4p1-flash-1214` on the platform API. If it returns 403, switch to `auto`, restricted to open models, and log which model answered
- [x] Keys (Fireworks, Groq) set only in Vercel environment variables
- [x] `.env` files exist only locally, and are in `.gitignore`; nothing key-like is committed
- [x] The page shows the name, the **Record** button, and the line "Say something you would tell your class."
- [x] One saved example (a pre-recorded sentence and its pre-muffled beginner version, made offline from the ticket 00 recordings) plays over the public link on a phone, with no API calls

## Out of scope

Recording, transcription, word levels, level buttons, blur, Fix it, share.

## Handoff

Done 16 Dec 2026. Public link https://half-heard.vercel.app tested on a phone by Srinivas; both saved-example clips play clearly. Keys set in Vercel only; `/api/health` returns `{"groq":true,"fireworks":true}`. Fireworks `deepseek-v4p1-flash-1214` returns 403 on the Nexus plan, so the app uses `auto` (answered as `deepseek-v4p1-flash-1214-ultrafast`). Groq rate limit seen: `x-ratelimit-limit-requests: 100`, reset `14m24s`. GitHub repo connected to the Vercel project; every push to `main` deploys. Next step: ticket 02.
