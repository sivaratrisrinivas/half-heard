# 02 — Rough end-to-end

Status: done
Time limit: 2 hours
Depends on: 01 (deployed page)

A deliberately rough pass so the real effect can be heard on day one. Hardcoded values are fine; nothing here needs to be kept.

## Done when

You record the demo sentence in the browser, see the text, and hear the beginner version — your own recording with the four lost words muffled. And the word-edge test passes: at least 8 of 10 sentences through real Groq calls have no clear leftover of a lost word and no damage to the words beside it.

## Checklist (test by hand)

- [x] The browser records audio and sends it to the server
- [x] ElevenLabs Scribe `scribe_v3` returns the sentence as text with word timings
- [x] Word edges: Scribe's own start/end for each lost word, ±30 ms, clamped to the Scribe start/end of the word beside it; no quiet-point snapping (final rule, 16 Dec 2026)
- [x] The four lost words are hardcoded: grab, scissors, drawer, dotted
- [x] The browser muffles them with Web Audio using the m-350 settings: 8th-order Butterworth low-pass, 350 Hz, Scribe edges ±30 ms clamped to neighbours, ~40 ms fades inside the window, loudness matched
- [x] The muffled beginner version plays end to end, on the deployed page
- [x] Word-edge test: 10 different sentences through the real speech-to-text call (Groq in the first run, Scribe `scribe_v3` in the final), each checked by ear — passed 8 of 10 on the first run; the v2 edges fixed 02, 03 and 06

## Notes

- Transcription switched to **ElevenLabs Scribe `scribe_v3`** on 16 Dec 2026, by the 10-recording test (Scribe 9/10, Groq turbo 5/10, Deepgram 5/10). The open-weight reading is being checked with the organisers, so the speech-to-text call lives only in `app/api/transcribe/route.ts` — one file, easy to swap back to Groq.
- Final clips for the ear test: `.voice-test/ticket02/final/01.mp3` … `10.mp3`, made offline from the saved recordings with the saved Scribe results, the same quiet-point snapping and the approved 350 Hz filter. Sentence 08 uses Scribe's timings with the text corrected by hand ("swab sweat" read as "swap", "seeds" as "seats").

## Ear test (16 Dec 2026)

Passed the bar: **8 of 10 ok**. Not ok: **02** and **03** (damage to nearby words) and **06** (a leftover).

- **02 — "the" after "Skim" is muffled.** The old window for Skim is 1.33–1.89; Scribe puts "the" at 1.78–1.88, so 100 ms of the 100 ms word is inside the muffle. Cause: snapping moved Skim's end outward (1.72 → 1.84) and the window then ran to 1.89. No other 02 neighbour overlaps.
- **03 — no neighbour's Scribe span overlaps a window, but the windows sit on the neighbours' edges and cut into the lost words.** "Swap" window 1.12–1.62 vs Scribe 1.06–1.68 (60 ms cut at each end); "worksheets" 1.89–2.71 vs 2.02–2.78 (70 ms of the word's end left unmuffled); "neighbor" 3.24–3.92 starts at Scribe's raw end of "your" (3.24) and ends 80 ms before Scribe's raw start of "and" (4.00), right where snapping put "and" (3.92) — the fade touches "and"; "underline" 4.27–4.89 starts at snapped "and" end 4.27 (raw end 4.22). Most likely damage: the fades at "your" and "and".
- **06 — leftover at both edges of "experiment".** Old window 2.43–3.18 vs Scribe 2.40–3.22: the first 30 ms and last 40 ms of the word were not muffled (snapping pulled both edges inward). "analyze" 1.55–2.22 vs 1.60–2.18 is fine; "the" (2.24–2.38) sits untouched between the two windows.

### v2 edges (saved results only, no new requests)

Second version: Scribe's own start/end for each lost word, ±30 ms, clamped to the Scribe start/end of the words beside it, no quiet-point snapping. Fades stay inside the window. Clips in `.voice-test/ticket02/final-v2/` (01, 02, 03, 06, 08), same loudness as `final/`. Old clips kept. `scripts/make-final-clips.mjs v2` rebuilds them; `muffleWindowsRaw` in `lib/muffle.mjs` is the new rule.

- 02: Skim 1.25–1.75 (was 1.33–1.89) — "the" 1.78–1.88 now bit-identical to the original.
- 03: Swap 1.03–1.71, worksheets 1.99–2.81, neighbor 3.27–3.81, underline 4.29–4.93 — full words covered; "your" ends 3.24 and "and" runs 4.00–4.22, clear of the windows.
- 06: analyze 1.57–2.21, experiment 2.38–3.25 — the missed 30 ms and 40 ms edges are now muffled; "the" (2.24–2.38) still untouched (experiment's window starts exactly at "the"'s Scribe end, 2.38, as the clamp allows).
- 01 and 08 also rebuilt to check nothing got worse; high-frequency drop above 500 Hz is 24.6–46.1 dB across the five.
- Waiting for Srinivas to compare `final/` and `final-v2/` by ear.
- History: Groq returned `x-ratelimit-limit-requests: 100` with a reset of `14m24s`. That looked like 100 requests a day, refilled one at a time. No longer used.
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

## Final result (16 Dec 2026)

- **Ear test, v2 edges: passed and chosen.** Srinivas compared `final/` and `final-v2/`: 02, 03 and 06 are better, 01 and 08 are the same. The v2 rule won: Scribe's own start/end for each lost word, ±30 ms, clamped to the Scribe start/end of the word beside it; no quiet-point snapping; 40 ms fades inside the window; loudness matched; m-350 filter unchanged.
- **The app uses only the new rule.** `app/api/transcribe/route.ts` returns Scribe's word times unsnapped; `app/page.tsx` widens the lost words with `muffleWindows` in `lib/muffle.mjs` (now the ±30 ms clamped rule). The old snapping code (`snapWords`, `frameRms`, the 50 ms windows) is deleted. The page muffles at the recording's native sample rate; the offline clips were rendered at 16 kHz from the uploaded WAVs — same rule, same filter.
- `scripts/make-final-clips.mjs` now renders all 10 clips with the final rule into `.voice-test/ticket02/final-v2/`; 01, 02, 03, 06 and 08 came out byte-identical to the v2 clips Srinivas judged. High-frequency drop above 500 Hz: 24.6–55.8 dB across all 10.
- Tests: `node scripts/test-local-save.mjs` passes (the local save hook refuses when `VERCEL` is set); `npm run build` passes.
- Keys: Srinivas added `ELEVENLABS_API_KEY` to Vercel and removed `GROQ_API_KEY`; `/api/health` returned `{"elevenlabs":true,"fireworks":true}` on the deployed page.
- **Live page tested by Srinivas: works.** Ticket 02 marked done 16 Dec 2026.

## Handoff (16 Dec 2026, session 3)

- **Done:** Scribe `scribe_v3` is live in the code as the only speech-to-text service (one file, easy to swap); final edge rule in BRIEF.md, `lib/muffle.mjs`, the route and the page; old snapping deleted; final clips in `.voice-test/ticket02/final-v2/`; ear test recorded; build and local-save test pass.
- **Left:** Srinivas tests the live page at https://half-heard.vercel.app — record the demo sentence, see the text, hear the four lost words (grab, scissors, drawer, dotted) muffled with no damage to neighbours. Ticket stays **in progress** until then.
- **Next step:** if the live page is good, tick the remaining checklist boxes in ticket 02, set `Status: done`, and start ticket 03 (word levels). If the live page differs from the clips, check that the deployed build has `ELEVENLABS_API_KEY` set and that `/api/health` returns `elevenlabs: true`.
