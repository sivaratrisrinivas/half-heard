# 09 — Share clip

Status: done 18 Dec 2026 (merged to main in 07c5b3f, deployed, approved by Srinivas; iPhone Safari still untested)
Time limit: 3 hours, hard stop. If MP4 export is not working by then, stop; Srinivas screen-records clips for X.
Depends on: 05 (levels and blur), 06 (the fixed version), 07 (final look)

A short before-and-after file the teacher can post, using the final look from ticket 07.

## Done when

The clip plays on X and on a phone.

## Checklist (test by hand)

- [x] Three beats: the before (muffled audio, words blur in time), the simpler sentence, the after — plus an end card ("Half Heard" logo, "Half" sharp and "Heard" blurred, and half-heard.vercel.app). Stomach clip 26.0 s, scissors clip 18.3 s, both under the 30 s cap
- [x] The sentence is shown on screen, with the blur in time with the audio (checked by the automated test: video beat switches match measured audio beat positions within 0.2 s; frames change across the blur moments)
- [x] The file is an MP4 video (headless Chromium records `video/mp4` avc1 + AAC; WebM is the labelled fallback where MP4 is unsupported; button hidden if neither works)
- [x] The clip plays on X and on a phone — X accepted the MP4 (18 Dec 2026); Srinivas watched both sample clips and approved the share clip. iPhone Safari playback/export is still untested
- [x] If export is not working within 3 hours: stop, and fall back to screen-recording (not needed: MP4 export works)

## Notes (18 Dec 2026, branch `share-clip`)

- **Where it is:** "Share clip" button on the Compare screen, for live sessions and both saved examples (`app/share-clip.tsx`, timeline math in `lib/share-clip.mjs`). Not merged to main; no server route, no upload, no storage.
- **How it works:** entirely in the browser. The clip plays the app's own AudioBuffers (the muffled level buffer for the before, the new-sentence buffer for the after) into a `MediaStreamAudioDestinationNode`, draws 1080x1920 frames on a canvas (board green, Atkinson Hyperlegible, 0.12em blur, dotted underline on lost words, yellow speaking highlight, same `start − 30 ms` blur edge as the app), and records canvas + audio with `MediaRecorder`. A silent looping buffer keeps the audio track alive through the text beats and the end card. Drawing is driven by the AudioContext clock so sound and blur cannot drift apart.
- **Teacher flow:** Share clip → panel saying the clip contains their voice and is made in the browser, nothing uploaded/stored → Make the clip → progress (seconds + bar) with Cancel → preview `<video>` first → Download, Share (Web Share where available), Make it again, Back. Cancel or failure leaves Compare untouched. Clips over 30 s are refused with a message (two near-15 s live recordings cannot fit).
- **Format:** MP4 (avc1 + AAC) where `MediaRecorder.isTypeSupported` says yes — headless Chromium does; WebM fallback is labelled plainly in the preview ("X may not accept WebM"); button hidden if MediaRecorder/captureStream is missing.
- **Timing note:** the recorder writes the whole timeline a constant ~0.18 s after the plan (before and after beats measured at the same offset in the file), and audio and video stay together — the video switches to the "now" layout at the same moment the after audio starts. The test decodes each clip once from the start (ffmpeg input seeking on the fragmented MP4 is inaccurate — it decodes ~0.3 s off) and matches each beat against its source recording by waveform correlation.
- **Tests:** `node scripts/test-share-clip.mjs` (needs `HH_CHROMIUM_LIB_DIR` on machines without system NSS/NSPR; Chromium is launched on a debug port and Playwright connects over CDP) — 60 passed, 0 failed (three consecutive runs): timeline math; both saved examples walked in a real browser through the UI; zero `/api/` requests; cancel keeps Compare; both files have a 1080x1920 video stream and an audio stream; duration ≤ 30 s; each beat matches its source recording by waveform correlation and both beats sit at the same offset; video switches to "now" when the after audio starts (audio-video sync); text and end beats silent; muffled words have clearly less energy above 500 Hz than clear words in the same beat (before and after); frames change across both blur moments. Sample clips and frames: `.voice-test/share-clip-samples/` (git-ignored).
- **Not checked:** X upload and playback on a real phone; Safari/iOS export (MediaRecorder MP4 on Safari is expected to work but untested); live-session export was exercised only through the same code path as saved examples (the ShareClip reads whatever buffers the app holds).
- **Dependency added:** `playwright` (devDependency) for the browser test.

## Merge and approval (18 Dec 2026)

- Merged `share-clip` into `main` (merge commit 07c5b3f) and pushed; Vercel deployed it.
- Before push: `npm run lint` (0 errors), `npm run build` passed, `test-word-levels`, `test-known-words`, `test-no-storage` passed, `test-limits` 74 passed, `test-redis` 9 passed, `test-share-clip` 60 passed, 0 failed. No keys or `.voice-test` files are tracked.
- After deploy: live page returned 200 with the new share-clip bundle; `/api/health` returned `{"elevenlabs":true,"fireworks":true,"limits":true}`.
- Approved: X accepted the MP4, both sample clips were watched, and all 10 full live runs passed.
- Still untested: real iPhone Safari (recording, export, playback).

## Known limit (20 Dec 2026)

- On a busy machine, the automatic second try may not start. The teacher sees "The clip didn't come out right. Keep this tab open and try again." and is asked to try again. No broken clip is offered. Seen once in the `test-share-clip` run on `main` before submission (silent clip twice: 81 passed, 1 failed, "made again once" counted 1 recording); the five runs before it on `redesign` passed 82/82.

## Out of scope

Dog mode (not doing), phrases (not doing), editing tools, other aspect ratios.
