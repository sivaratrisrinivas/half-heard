# 05 — Hear it

Status: todo
Time limit: 6 hours
Depends on: 02 (rough flow), 03 (word levels), 04 (invented words)

Wire the real pieces into the already-working rough flow. This is the core of the product.

## Done when

A stranger records a sentence and hears the beginner version in their own voice.

## Checklist (test by hand)

- [ ] Real word levels and real checked invented words are wired in (no more hardcoded words)
- [ ] The user confirms the voice is their own before cloning
- [ ] Voice cloning follows the method chosen in ticket 00
- [ ] The server signs every voice ID it creates (HMAC secret in Vercel env); tokens expire after 30 minutes; the server refuses any voice ID it did not sign
- [ ] Cloned voices are named with the `hh-temp` prefix; a new session deletes prefixed voices older than 30 minutes
- [ ] Recording stops itself at 15 seconds, with a gentle "keep it to one instruction" note
- [ ] Audio is held in server memory for one request only; nothing is written to disk or logged
- [ ] The voice is deleted when the session ends, and on failure
- [ ] Stranger test: someone other than Srinivas records a sentence and hears their beginner version

## Out of scope

Level buttons, blur timing, Fix it, share clip, credit-floor checks (ticket 09).
