# 02 — Rough end-to-end

Status: in progress
Time limit: 2 hours
Depends on: 01 (deployed page)

A deliberately rough pass so the real effect can be heard on day one. Hardcoded values are fine; nothing here needs to be kept.

## Done when

You record the demo sentence in the browser, see the text, and hear the beginner version — your own recording with the four lost words muffled. And the word-edge test passes: at least 8 of 10 sentences through real Groq calls have no clear leftover of a lost word and no damage to the words beside it.

## Checklist (test by hand)

- [ ] The browser records audio and sends it to the server
- [ ] Groq `whisper-large-v3-turbo` returns the sentence as text with word timings
- [ ] Word edges are snapped to quiet points (quietest ~10 ms frame within about ±120 ms of the model boundary)
- [ ] The four lost words are hardcoded: grab, scissors, drawer, dotted
- [ ] The browser muffles them with Web Audio using the m-350 settings: 8th-order Butterworth low-pass, 350 Hz, ~50 ms windows clamped so neighbours are not covered, ~40 ms fades, loudness matched
- [ ] The muffled beginner version plays end to end, on the deployed page
- [ ] Word-edge test: 10 different sentences through the real Groq call, each checked by ear — pass is at least 8 of 10 with no clear leftover of a lost word and no damage to the words beside it; write the results here

## Notes

- Groq returned `x-ratelimit-limit-requests: 100` with a reset of `14m24s`. That looks like 100 requests a day, refilled one at a time. Confirm it on the Groq limits page.
- Save each transcription from the 10-sentence test to a Git-ignored file (for example under `.voice-test/`), so we don't use up requests by repeating them.

## Out of scope

Real word levels, level buttons, blur timing, Fix it, share clip, error handling.

## Handoff

Done up to the service choice on 16 Dec 2026; stopped at the 150k context limit before switching the app code.

### What works now

- Plain page with a Test sentence dropdown (10 handwritten sentences and their lost words), Record/Stop, transcript, Play original, Play beginner (muffled), and the saved example.
- Browser records mono with `autoGainControl: true`, caps at 15 s, uploads a 16 kHz mono WAV. The server rejects non-mono, over 15 s, or over 3 MB before calling the speech service.
- Local save hook writes the WAV and speech JSON under `.voice-test/ticket02/` only when `LOCAL_SAVE_DIR` is set and `VERCEL` is unset; it refuses when `VERCEL` is set. `scripts/test-local-save.mjs` passes.
- Word edges are snapped to quiet points (quietest 10 ms frame within ±120 ms of the model boundary).
- Browser muffle uses Web Audio with four Butterworth biquad low-pass sections at 350 Hz with Q in dB −5.85, −4.42, −0.92, 8.17 (8th-order total). Numeric check matches the ideal 8th-order Butterworth within 0.02 dB at 500 Hz and gives −3.02 dB at 350 Hz; the old all-0.707 chain gave −12.04 dB. Muffle uses ~50 ms windows clamped so neighbours are not covered, 40 ms fades, and loudness matched. `scripts/check-muffle.mjs` prints the numbers.
- Lost words accept British/American spellings; lost words missing from the transcript show as “Not found”.
- **The app code still calls Groq `whisper-large-v3-turbo`** in `app/api/transcribe/route.ts`.

### Speech-to-text results on the 10 saved recordings

| Service / option | Exactly right (ignoring capitals, punctuation, British/American spelling) | Notes |
|---|---|---|
| Groq A: `whisper-large-v3-turbo`, raised to −3 dBFS peak | 5/10 | avg 567 ms |
| Groq B: `whisper-large-v3`, as-is | 7/10 | avg 513 ms |
| Groq C: `whisper-large-v3`, raised | 6/10 | avg 530 ms |
| Groq D: C + general prompt “A teacher gives short instructions to a class.” | 6/8 valid (2 missing) | Daily quota hit; D 03 and D 09 never run |
| E: Deepgram Nova-3, `en-IN`, `smart_format=true`, no hints | 5/10 | avg 950 ms; list cost $0.0051 (covered by free credit) |
| F: ElevenLabs Scribe `scribe_v3`, `en`, word timestamps, no hints | **9/10** | avg 1274 ms; ~347 credits (~$0.06–0.07 paid, $0 on free credits) |

Groq budget note: the first comparison run retried 429s too fast (62 HTTP attempts, 38 successful) and then hit the daily quota. Do not run the missing D sentences. Both Deepgram and Scribe returned start/end for every word.

### Final decision

Use **ElevenLabs Scribe `scribe_v3`** (passed with 9/10; Deepgram 5/10). The code still uses Groq and must be switched.

### Saved data (Git-ignored, under `.voice-test/ticket02/`)

- `test-01.wav` … `test-10.wav`: the 10 recordings as uploaded (16 kHz mono).
- `test-01.json` … `test-10.json`: raw Groq results from the first run.
- `experiments/A` … `experiments/D`: Groq option results (`test-XX.json`).
- `experiments/E`: Deepgram Nova-3 results; `experiments/F`: **ElevenLabs Scribe v3 results** (`test-XX.json` with text, words, start/end, raw response).
- `experiments/normalized`: peak-normalized WAVs used for raised-volume options.
- `a-sentence.*`: the existing demo-sentence recording and Groq result.

### Edge change tried and undone

Tried: a snapped edge may only move outward to a quiet frame, never inward past the model’s start/end, clamped to the neighbouring words. For “sketch” this changed snapped 3.00–3.18 back to 2.88–3.24 (raw span), and it changed 82 edges by up to 120 ms, including scissors 3.27–3.68 → 3.38–3.78, grab 2.86–3.25 → 2.74–3.14, underline 4.23–4.89 → 4.12–4.80, and worksheet (10) 2.06–2.66 → 1.94–2.54. Reverted to the earlier quiet-point snapping because it moved words like “scissors” away from times Srinivas had approved. Fix edges only after choosing the service.

### Test observations from Srinivas’s ear (first run, Groq)

01 ok; 02 all four muffled; 03 swap and worksheets heard muffled, neighbour and underline were actually muffled (−48.7 dB and −42.1 dB above 500 Hz, just not noticed); 04 ok; 05 diagram muffled, sketch window had shrunk; 06 analyse muffled, experiment misheard as “experimental”; 07 nothing muffled, Groq wrote “Jod and Chish on your bed”; 08 snip muffled, Groq wrote “shrub … shrub seeds”; 09 circle muffled, Groq wrote “mountains and groups”; 10 worksheet muffled. Main causes: Groq misheard 9 lost words; snapping shrank sketch. AGC value shown on the page was not saved in the JSON files.

### Exact next step

Switch `app/api/transcribe/route.ts` (and the page if needed) from Groq to **ElevenLabs Scribe `scribe_v3`** with word timestamps, then make 10 final muffled clips from the saved recordings (or fresh takes) for Srinivas to judge by ear; pass is 8 of 10 ok with no clear leftover and no damage beside the word.
