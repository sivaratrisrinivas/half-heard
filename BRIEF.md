# Half Heard: project brief

Hear your own instructions the way a beginner hears them.

This file is the source of truth for what we are building. If code and this file disagree, stop and ask.
Work happens one ticket at a time, from `docs/tickets/`. Decisions below were agreed on 16 Dec 2026.

## Facts that don't change

| | |
|---|---|
| Event | Fireworks Ultra-fast Buildathon, Indie track, open-weight models only |
| Deadline | Monday 21 Dec 2026, 1:29 PM IST (07:59 UTC). Target: submit by 10 AM IST |
| Feature freeze | Saturday 19 Dec, 6 PM IST |
| Builder | One person, full time, using Claude Code through Fireworks Nexus |
| Starting point | New repository. No existing audio or speech code |
| Judged on | Use of Nexus (required), originality, ambition, working end to end. Final weights are not published |

## What

A web page. A new English teacher records one instruction. The page plays it back in their voice, with the words a learner would not know replaced by invented words. One button then suggests a simpler version.

**User:** a new English teacher, preparing a lesson.

### The demo path

This is the whole product. Anything that does not serve it is out of scope.

1. The page shows one button, **Record**, and the line "Say something you would tell your class."
2. The teacher says: "Could you grab the scissors from the drawer and cut along the dotted line?"
3. The sentence appears as text.
4. They press **Beginner** and hear: "Could you *brask* the *flimmers* from the *troaler* and cut along the *plonded* line?" The four lost words blur on screen.
5. They press **Elementary**. "Scissors" and "drawer" come back. They press **Intermediate**. Everything comes back.
6. They go back to Beginner and press **Fix it**. It shows "Take the scissors. Cut on this line." and the hint "Hold up the scissors."
7. They play the fixed line as a beginner. Only "scissors" is still lost.
8. They press **Share** and get a short before-and-after clip.

## Why

- **The pain:** teachers think they are being clear, and students are lost. Teachers are told to use simpler words, but they can't hear which words are the problem.
- **The insight:** the words a beginner loses are often the ones that matter. In the demo sentence, a beginner loses only 4 of 14 words, but those 4 include what to pick up and where it is.
- **The feeling we want:** "Oh no, is that what they hear?" Then: "I can fix that."
- **Supporting study:** in one reading study, no learner understood a text well enough when one word in five was unknown. Source: https://www.cambridge.org/core/product/DFCA6605076705D5762C98F286D16B27

### What already exists

- Gibberish videos such as *Skwerl* show how English sounds to outsiders. They are fixed videos, not your own sentence.
- Blog posts and research swap hard words for nonsense in **text**.
- A quick search found no tool that does this to your own speech. That is not proof that none exists.

## How

### Flow

```
record -> speech to text (Groq) -> look up each word's level -> choose lost words
       -> invent replacements -> check them in code -> speak in the user's voice, with character timings
       -> blur lost words in time with the audio -> play
```

### Services

| Job | Use | Notes |
|---|---|---|
| Speech to text | Groq `whisper-large-v3-turbo` | Open-weight whisper, fast, free tier. Fireworks no longer serves a transcription endpoint (its docs page is gone), so we do not depend on it |
| Invented words and Fix it | Fireworks `deepseek-v4p1-flash-1214` | Platform API at `https://api.fireworks.ai/inference/v1`. Day one: check the key can call a named model. If it returns 403, use `auto`, restricted to open models, and log which model answered. Backup model: `glm-5p3-flash` |
| Voice | ElevenLabs instant voice cloning and text to speech | Speaking model chosen in the voice test: `eleven_v4`, `eleven_flash_v2_5` or `eleven_multilingual_v2`. Character timings from the `with-timestamps` endpoint |
| Word levels | CEFR-J Vocabulary Profile 1.5 | https://github.com/openlanguageprofiles/olp-en-cefrj |

API keys stay on the server (Vercel environment). Never send them to the browser or commit them.

### Word level rules

- Learner levels: Beginner = A1, Elementary = A2, Intermediate = B1.
- A word is **lost** if its level is above the chosen learner level.
- Compare base forms as well as the written form, so "dotted" and "ends" are handled. Use the lowest level found.
- Some headwords in the list hold several spellings split by `/`. Split them.
- Names and numbers are never lost.
- A word missing from the list counts as lost. The allow-list is currently empty; add a word only if a real test shows that marking it lost is clearly wrong.
- **Known gap:** knowing "hand" and "in" does not mean knowing "hand in". Do not try to solve this now. Say so in Limits.

Checked results, to use as test cases (these sentences are code test cases, not the saved examples):

| Sentence | Beginner | Elementary | Intermediate |
|---|---|---|---|
| Could you grab the scissors from the drawer and cut along the dotted line? | loses grab, scissors, drawer, dotted | loses grab, dotted | loses nothing |
| Take the scissors. Cut on this line. | loses scissors | loses nothing | loses nothing |
| Hand in your worksheet before the bell. | loses worksheet (not in the list) | same | same |

### Invented word rules

- Sounds like a possible English word, and is easy to say.
- Same number of syllables and the same ending as the original (-s, -ed, -ing).
- Is not a real word. Code checks this against a full English dictionary, not only the learner list.
- Is not rude and does not sound close to a rude word.
- The same original word gets the same invented word at every level and on every replay.

### Fix it

1. The model writes a simpler sentence with the same meaning.
2. Code checks every word against the chosen level.
3. If words are still too hard, send those words back and ask again, up to 3 tries.
4. If a hard word must stay, keep it and add a hint to show it with hands or an object.

The model suggests and the word list decides. Never show a fix as "clear" if the code check failed.

### Voice: decided by a test, run first (ticket 00)

Two stages, before anything else. If all three methods fail, stop the project.

**Stage 1 — pick the speaking model.** Speak one sentence containing invented words in Srinivas's cloned voice with `eleven_v4`, `eleven_flash_v2_5` and `eleven_multilingual_v2`. Listen and choose one; keep the second choice for the retry rule. Also confirm the chosen model returns character timings from the `with-timestamps` endpoint.

**Stage 2 — pick how we get the voice.**

- A. Clone from the single sentence. Smoothest.
- B. One-time setup: read the passage in `docs/voice-passage.md` (about 160 words, about a minute), then use any sentence.
- C. A ready-made voice.

10 clips each for A, B and C — 30 clips total, shuffled so the method is not visible, every clip containing invented words. For A and B, mark each clip **natural** (yes/no) and **sounds like me** (yes/no); a method passes with 8 of 10 on both marks. C passes with 8 of 10 natural. If a method fails narrowly on either mark, retry it once with the second-choice model. Choose A if it passes, otherwise B, otherwise C. Record the time and credits each method used.

If B wins, the 15-second recording cap does not apply to the setup passage.

### Playback rules

- If no words are lost at the chosen level, play the original recording. No new call.
- Otherwise speak that level's version. The Beginner version is made right after transcription; Elementary is made in the background while the teacher listens; Intermediate is made on demand.
- Lost words blur in time with the audio, using the character timings.

### Safety and cost

- Ask the user to confirm that the voice is their own before cloning.
- Audio lives in server memory for one request only. Never written to disk, never logged, no database. Transcripts are never logged.
- Session state: the signed voice token and the invented-word map live in the browser's sessionStorage. The live-session count lives in localStorage.
- The server signs every voice ID it creates with a secret (HMAC); the token expires after 30 minutes. The server refuses any voice ID it did not sign.
- Cloned voices are named with the prefix `hh-temp`. A new session deletes prefixed voices older than 30 minutes, and a cleanup job runs at least once a day. The voice is also deleted when the session ends, on failure too. The page must not promise deletion faster than this.
- The ElevenLabs account has about 31,000 credits and 8 free voice slots. Before each session the server checks remaining credits: below 10,000, the page offers saved examples only. At most 8 voices at once, with a polite refusal when full. Two live sessions per browser.
- Recording caps at 15 seconds, with a gentle "keep it to one instruction" note.
- Saved examples: three sentences, the full path pre-rendered in Srinivas's voice, no API calls, labeled as saved examples. Every fixed version passes the same word-level check or shows a hint.
  1. "Could you grab the scissors from the drawer and cut along the dotted line?"
  2. "Skim the passage, then jot down the gist in your own words."
  3. "Swap worksheets with your neighbour and underline anything that looks odd."

### Share clip

Three beats: the original sentence, the beginner version, the fixed version — about 20 seconds, as an MP4 video with the sentence on screen and the blur in time with the audio. If MP4 export is not working within 3 hours, stop; Srinivas screen-records clips for X instead.

## Not building

Accounts, history, settings, other languages, live calls, accent scoring, mobile apps, medical use, lesson-plan upload.

Dog mode (the listener knows only words you type in) is a joke for launch day. Build it only if every slice below is done before the freeze.

## Slices

Tickets live in `docs/tickets/`, one file each. Build one at a time, in order. Each one ends with something you can show.

| # | Ticket | Done when | Limit |
|---|---|---|---|
| 0 | **00 Voice test** | Speaking model and voice method (A, B or C) chosen, or the project stopped | 3 h |
| 1 | **01 Live skeleton** | Empty page deployed, keys on the server, one saved example plays; public link works on a phone | 2 h |
| 2 | **02 Rough end-to-end** | You record the demo sentence and hear the beginner version in your own voice, invented words written in by hand | 2 h |
| 3 | **03 Word levels** | Text in, lost words out, for all three levels; all test cases above pass | 2 h |
| 4 | **04 Invented words** | Lost words in, checked replacements out; 50 words produce no real or rude words | 2 h |
| 5 | **05 Hear it** | A stranger records a sentence and hears the beginner version | 6 h |
| 6 | **06 Levels and blur** | Three level buttons, blur in time with the audio; switching levels never replays stale audio | 2 h |
| 7 | **07 Fix it** | Simpler sentence, code check, hints; 20 different sentences each give a passing fix or a clear hint | 4 h |
| 8 | **08 Share clip** | Before-and-after file; the clip plays on X and on a phone | 3 h |
| 9 | **09 Polish and limits** | Loading states, error messages, cost cap, privacy note; the whole demo path runs 10 times, every failure written down | 4 h |
| 10 | **10 Package** | README, write-up, video, usage proof; every submission item ready | Sunday |

If time runs short, cut in this order: dog mode, the share clip, the Intermediate button.

## Submission needs

- Public GitHub repository, started during 14 to 20 December
- Project overview: user, problem, approach
- Demo video showing the app working with a real input, how Nexus was used, and the line "My favorite feature about Fireworks Nexus is..." with an example from this build
- Track, coding agent and Nexus model option
- A redacted Nexus dashboard screenshot, sent privately
- A note on limits, and on which AI tools helped

Keep a running `docs/nexus-log.md`: date, slice, what Nexus did, which model served it if shown, and one useful or surprising thing. The video needs real examples.

## Limits to state openly

This is a simulation. Real learners differ, and their first language matters. A word list can't tell you exactly what someone understands. Say "simulates" or "may hear". Never say "exactly what they hear".

## Credits

Word levels: CEFR-J Wordlist Version 1.5, compiled by Yukio Tono, Tokyo University of Foreign Studies. Free for research and commercial use with citation. Show this in the README and on the page.

## Open decisions

None. The voice method (A, B or C) is decided by the voice test in ticket 00.

## Look

Name: **Half Heard**, two words. Links and repository: `half-heard`. In the logo, "Half" is sharp and "Heard" is blurred. Lost words in the app blur the same way. Large type, few controls, and works with the sound off.
