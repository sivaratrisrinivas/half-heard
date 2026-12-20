# Half Heard: project brief

Hear your own instructions the way a beginner hears them.

This file is the source of truth for what we are building. If code and this file disagree, stop and ask.
Work happens one ticket at a time, from `docs/tickets/`. Decisions below were agreed on 16 Dec 2026. The voice method was decided by the ticket 00 test on 16 Dec 2026: keep the user's real recording and muffle the lost words.

## Facts that don't change

| | |
|---|---|
| Event | Fireworks Ultra-fast Buildathon, Indie track. Open-weight models apply to the coding agent (via Nexus) and to Make it simpler, not to speech to text — Srinivas is checking this with the organisers (16 Dec 2026), so the speech-to-text code stays in one file that is easy to swap |
| Deadline | Monday 21 Dec 2026, 10:29 AM IST. We submit by Sunday 20 Dec 2026, 10 PM IST. Judging is listed for 21 Dec 2026, 18:30 UTC |
| Feature freeze | Saturday 19 Dec, 6 PM IST |
| Model option | Open only, requested and under review. Closed models are at about 0.16% of Nexus usage and must stay under 10% |
| Free Nexus access | Ends after 22 Dec 2026. What happens to our Fireworks key after that is unconfirmed. Judges may open the app later than that |
| Builder | One person, full time, using Claude Code through Fireworks Nexus |
| Starting point | New repository. No existing audio or speech code |
| Judged on | Use of Nexus (required), originality, ambition, working end to end. Final weights are not published |

## What

A web page. A new English teacher records one instruction. The page plays their own recording back, with the words a learner would not know muffled. One button then suggests a simpler version.

**User:** a new English teacher, preparing a lesson. It is for rehearsing before class, not for use during class.

### The demo path

This is the whole product. Anything that does not serve it is out of scope.

1. The first screen says "Hear which words your students may miss." and "Say one instruction. We'll muffle the words a beginner may not know." A green panel shows the scissors sentence with its hard words slowly blurring. One button, **Record**, and a small link, **Hear an example**.
2. The teacher taps Record (sound movement and time left on screen), says: "Could you grab the scissors from the drawer and cut along the dotted line?", then taps **Stop**. While it is turned into text, the green panel shows soft pulsing lines where the sentence will appear, with "Turning your recording into text…" (still lines under reduced motion).
3. The muffled Beginner version plays by itself (if the browser blocks autoplay, one **Play** button appears). The sentence sits in the green panel and grab, scissors, drawer and dotted blur in time with the audio. The page says "A beginner may miss 4 words."
4. The small **Beginner** link opens the levels. **Elementary**: "scissors" and "drawer" come back. **Intermediate**: everything comes back. Tapping a word opens its options (correct it, "This is a name", "My class knows this").
5. Back at Beginner they press **Make it simpler**. It shows "Take the scissors. Cut on this line." with the hint "Hold up the scissors." right beside "scissors". Small links: **Another idea**, **Write my own**. If no simpler sentence comes back, the page says "We couldn't find a simpler sentence right now. Try again, or write your own." with a **Try again** link and the box to write their own. The page never says "Fix it".
6. They press **Say it yourself**, record the new sentence in their own voice and hear it as a beginner. The words muffled are the ones they actually said, even if they differ from the suggestion.
7. **Compare** shows the drop largest, with the real numbers: "From 4 missed words to 1" ("From 1 missed word to 0"; "Still 2 missed words" if nothing changed; "Up from 1 missed word to 3" if more are missed; "No missed words, before or now"). Then Before and Now with the missed words for each. They press **Share clip** and get a short before-and-after clip, checked before it is shown under "Watch it first" (see Share clip). Small links: **Play both** and, for live recordings, **Say it again** and **Change level** (Start again is in the header).
8. If no words are lost, the page says "Nice and clear!" with one button, **Try another**. Errors stay on the screen where they happened, with one main button for the next step.

## Why

- **The pain:** teachers think they are being clear, and students are lost. Teachers are told to use simpler words, but they can't hear which words are the problem.
- **The insight:** the words a beginner loses are often the ones that matter. In the demo sentence, a beginner loses only 4 of 14 words, but those 4 include what to pick up and where it is.
- **The feeling we want:** "Oh no, is that what they hear?" Then: "I can fix that."
- **Supporting studies, stated honestly:** Hu and Nation (2000) was a reading study: no learner understood a text well enough when one word in five was unknown. Van Zeeland and Schmitt (2013) was a listening study using informal stories. Neither is a rule for classrooms; do not present 95% as a classroom target. Source: https://www.cambridge.org/core/product/DFCA6605076705D5762C98F286D16B27

### What already exists

- Gibberish videos such as *Skwerl* show how English sounds to outsiders. They are fixed videos, not your own sentence.
- Blog posts and research swap hard words for nonsense in **text**.
- I couldn't find a tool that does this for what you say out loud. That is not proof that none exists.

## How

### Flow

```
record -> speech to text and word timings (ElevenLabs Scribe v3) -> widen each lost word's Scribe edges by 30 ms, clamped to its neighbours
       -> look up each word's level -> choose lost words
       -> muffle the lost words in the browser (Web Audio, 350 Hz low-pass)
       -> blur lost words in time with the audio -> play
```

### Services

| Job | Use | Notes |
|---|---|---|
| Speech to text and word timings | ElevenLabs Scribe `scribe_v3` | Word timestamps come from the same call (`timestamps_granularity: word`). Chosen by the ticket 02 test on 16 Dec 2026: 9/10 sentences exactly right, vs Groq turbo 5/10 and Deepgram 5/10. Costs 330 ElevenLabs credits per minute. The call lives in one file, `app/api/transcribe/route.ts`, so the service is easy to swap. Fallback if the organisers read the rules differently: Groq `whisper-large-v3-turbo` |
| Make it simpler | Fireworks `auto` (open models only) | Platform API at `https://api.fireworks.ai/inference/v1`. Day-one check (16 Dec 2026): `deepseek-v4p1-flash-1214` returns 403 on the Nexus plan, so the app uses `auto`. `auto` answered with model `deepseek-v4p1-flash-1214-ultrafast`; log which model answers. Backup model: `glm-5p3-flash` |
| Word levels | CEFR-J Vocabulary Profile 1.5 | https://github.com/openlanguageprofiles/olp-en-cefrj |
| Voice | none | The user's own recording, muffled in the browser with Web Audio. No ElevenLabs, no voice cloning |

API keys stay on the server (Vercel environment). Never send them to the browser or commit them.

### Word level rules

- Learner levels: Beginner = A1, Elementary = A2, Intermediate = B1.
- A word is **lost** if its level is above the chosen learner level.
- Compare base forms as well as the written form, so "dotted" and "ends" are handled. Use the lowest level found.
- Some headwords in the list hold several spellings split by `/`. Split them.
- Names and numbers are never lost. A word at the start of a sentence that is in neither the CEFR-J list nor the English word list (SCOWL, lowercase words only, loaded on demand) is treated as a name ("Srinivas is late to class"). A word missing from CEFR-J that is a normal English word (worksheet, skim, jot, swap, erase) still counts as lost. The teacher can also tap any word and choose "This is a name" to mark it as a name (never lost at any level); tapping again offers "Not a name".
- A word missing from the list counts as lost. The allow-list holds only modern words that beginners now know but the CEFR-J 1.5 list (built for 2018 course books) marks as hard or omits, shown wrong by the ticket 03 test run (16 Dec 2026): **laptop** (B2 in the list), **app** (missing), **website** (A2), **online** (A2), **wifi** (missing). Their plurals resolve through base forms. email, internet and okay are already A1 in the list, so they are not on it. Add a word only if a real test shows that marking it lost is clearly wrong.
- **Known gap:** knowing "hand" and "in" does not mean knowing "hand in". Do not try to solve this now. Say so in Limits.
- **Teacher override:** the teacher can tap a lost word and choose "My class knows this". That unmuffles and unblurs the word right away, updates the count, and covers its other forms (cut, cutting). It is easy to undo, remembered in this browser only (localStorage), mentioned in the privacy note, and Make it simpler and the "after" result treat the word as known. Saved examples always start in their original state.

Checked results, to use as test cases (these sentences are code test cases, not the saved examples):

| Sentence | Beginner | Elementary | Intermediate |
|---|---|---|---|
| Could you grab the scissors from the drawer and cut along the dotted line? | loses grab, scissors, drawer, dotted | loses grab, dotted | loses nothing |
| Take the scissors. Cut on this line. | loses scissors | loses nothing | loses nothing |
| Hand in your worksheet before the bell. | loses worksheet (not in the list) | same | same |

**Strong demo candidate** (live test, 17 Dec 2026): "Srinivas is late to class because he has a stomach ache. He needs to go to the clinic and get a tablet." Lost words at Beginner: stomach (A2), ache (B1), clinic (B1), tablet (B1). The sentence-initial name "Srinivas" is not lost since the ticket 05 name rule (sentence-start word in neither CEFR-J nor the English word list), so four words are muffled.

### Voice: muffle the real recording (decided in ticket 00)

- Keep the user's real recording. Muffle only the lost words, with the settings that passed the ticket 00 test (`m-350`): a steep low-pass filter, 8th-order Butterworth, 350 Hz cutoff.
- Final edge rule (decided by the ticket 02 ear test, 16 Dec 2026): start from Scribe's own start and end for each lost word, add 30 ms on each side, and never go past the Scribe start or end of the word beside it. No quiet-point snapping. The v2 edges beat the earlier snapped edges on sentences 02, 03 and 06 and tied on 01 and 08.
- Fade in and out over about 40 ms inside that window (shorter if the window is shorter); match loudness so the muffled words don't sound like gaps.
- Do the muffling in the browser with Web Audio if it works well, so changing level is instant.
- The recording goes to our server and to ElevenLabs (Scribe) only for transcription. We do not store it.
- What the test showed: at 350 Hz a listener missed scissors, drawer and dotted, but still heard the short word "grab". Say "may hear" on the page.

### Playback rules

- If no words are lost at the chosen level, play the original recording untouched.
- Otherwise muffle that level's lost words in the browser. Switching levels is instant and never replays stale audio.
- Lost words blur in time with the audio, using the word timings.

### Make it simpler

1. The model writes a simpler sentence with the same meaning.
2. Code checks every word against the chosen level.
3. If words are still too hard, send those words back and ask again, up to 3 tries.
4. If a hard word must stay, keep it and add a hint to show it with hands or an object.
5. The teacher records the new sentence in their own voice and hears it as a beginner. Muffle the words they actually said, even if they differ from the suggestion.

The model suggests and the word list decides. Never show a fix as "clear" if the code check failed.

### Safety and cost

- The recording goes to our server and to ElevenLabs (Scribe) only for transcription. Audio lives in server memory for one request only. Never written to disk by us, never logged, no database. Transcripts are never logged. ElevenLabs does not publish a fixed deletion time for speech-to-text audio, and zero-retention mode is enterprise-only (checked 16 Dec 2026) — so the privacy note must say only "recordings go to ElevenLabs to be turned into text", nothing more.
- Session state: the live-session count lives in localStorage (two live sessions per browser).
- Simple per-visitor limits on ElevenLabs and Fireworks calls (transcriptions and simpler-sentence requests).
- Recording caps at 15 seconds, with a gentle "keep it to one instruction" note.
- Saved examples: two journeys behind "Hear an example" (scissors first, the sentence shown on the first screen; stomach ache second, from the first example's Compare screen with "Another example"), pre-recorded and pre-muffled at Beginner ahead of time, no microphone or API calls, labeled as saved examples. Each walks hear it → fix it → compare and skips the recording step. Every fixed version passes the same word-level check or shows a hint.
  1. "Srinivas is late to class because he has a stomach ache. He needs to go to the clinic and get a tablet." → "Srinivas is late to class because his stomach hurts. He needs to see the doctor and get medicine." (hint: point to your stomach)
  2. "Could you grab the scissors from the drawer and cut along the dotted line?" → "Take the scissors, cut on this line." (hint: hold up the scissors)

### Share clip

Three beats: the original sentence, the beginner version (muffled), the fixed version — about 20 seconds, as an MP4 video with the sentence on screen and the blur in time with the audio. If MP4 export is not working within 3 hours, stop; Srinivas screen-records clips for X instead.

Never offer a cut-off or silent clip. Before "Watch it first", the browser checks the finished clip ("Checking the clip…"): its length is within 1 second of the plan, the picture is 1080x1920, and its sound decodes and is not silent during the before and after parts. While recording, it stops the attempt if the sound clock stops (the cause of a 6-second clip with no sound, 19 Dec 2026). A clip that fails is made again once, by itself ("Making the clip again…"). If it fails twice: "The clip didn't come out right. Keep this tab open and try again." If the browser can't decode its own clip but the length is right, the clip is shown with "Please check the sound before you share." If the tab is hidden while the clip is made, it stops: "The clip stopped because this tab was hidden. Keep this tab open and on screen, then try again."

## Not building

Accounts, history, settings, other languages, live calls, accent scoring, mobile apps, medical use, lesson-plan upload. No voice cloning, no invented words spoken aloud.

Dog mode (the listener knows only words you type in) is a joke for launch day. Build it only if every slice below is done before the freeze.

## Slices

Tickets live in `docs/tickets/`, one file each. Build one at a time, in order. Each one ends with something you can show.

| # | Ticket | Done when | Limit |
|---|---|---|---|
| 0 | **00 Voice test** | Done: method chosen — muffle the real recording (`m-350`) | done |
| 1 | **01 Live skeleton** | Empty page deployed, keys on the server, one saved example plays; public link works on a phone | 2 h |
| 2 | **02 Rough end-to-end** | You record the demo sentence and hear the muffled beginner version; word edges tested on 10 sentences, at least 8 of 10 clean | 2 h |
| 3 | **03 Word levels** | Text in, lost words out, for all three levels; all test cases above pass | 2 h |
| 4 | **04 Hear it** | A stranger records a sentence and hears the muffled beginner version; the recording is not stored | 6 h |
| 5 | **05 Levels and blur** | Three level buttons, blur in time with the audio; switching levels never replays stale audio | 2 h |
| 6 | **06 Fix it** | Simpler sentence, code check, hints; record the fixed sentence and hear it muffled; 20 different sentences each give a passing fix or a clear hint | 4 h |
| 7 | **07 Design** | Final look for the page on laptop and phone; the share clip uses this look | 4 h |
| 8 | **08 Polish and limits** | Loading states, error messages, per-visitor limits, privacy note; the whole demo path runs 10 times, every failure written down | 4 h |
| 9 | **09 Share clip** | Before-and-after file; the clip plays on X and on a phone | 3 h |
| 10 | **10 Package** | README, write-up, video, usage proof; every submission item ready | Sunday |

If time runs short, cut in this order: dog mode, the share clip, the Intermediate button.

## Submission needs

- Public GitHub repository, started during 14 to 20 December
- Project description: 180 characters at most
- Project overview: user, problem, approach
- Demo video showing the app working with a real input, how Nexus was used, and the line "My favorite feature about Fireworks Nexus is..." with an example from this build. Real human voice only — no AI voiceover
- Track, coding agent and Nexus model option
- Two redacted Nexus screenshots, sent privately: Analytics > Usage, and Savings
- A note on limits, and on which AI tools helped

Keep a running `docs/nexus-log.md`: date, slice, what Nexus did, which model served it if shown, and one useful or surprising thing. The video needs real examples.

## Limits to state openly

This is a simulation. Real learners differ, and their first language matters. A word list can't tell you exactly what someone understands. Say "simulates" or "may hear". Never say "exactly what they hear".

Half Heard checks single words and can miss phrases like "go ahead", where each word is easy on its own. Hu and Nation (2000) was a reading study, and Van Zeeland and Schmitt (2013) was a listening study using informal stories; neither gives a 95% rule for classrooms. It is for rehearsing before class, not for use during class.

## Credits

Word levels: CEFR-J Wordlist Version 1.5, compiled by Yukio Tono, Tokyo University of Foreign Studies. Free for research and commercial use with citation. Show this in the README and on the page.

## Open decisions

None. The voice method was decided in ticket 00: muffle the real recording.

## Look

Name: **Half Heard**, two words. Links and repository: `half-heard`. In the logo, "Half" is sharp and "Heard" is blurred. Lost words in the app blur the same way. Large type, few controls, and works with the sound off.

Redesign (19 Dec 2026, branch `redesign`): warm off-white page `#faf9f5`, near-black text `#0d0d0d`, one near-black pill button per screen (at least 56 px tall), large rounded corners. Headlines in Newsreader (SIL OFL, self-hosted); everything else in Atkinson Hyperlegible. Board green `#1b3a2d` is one large rounded panel that holds the sentence; highlighter yellow `#ffd84d` marks only the word being spoken. Anything besides the main action is a small text link or opens when tapped, over the page, so nothing moves. Footer: "A simulation. Real learners differ." and About. Link preview text: "Hear your own classroom instruction the way a beginner may hear it." Spacing, type scale and restraint learned from voicenotes.com (`taste/voicenotes/`); no artwork, logo, text or code copied.
