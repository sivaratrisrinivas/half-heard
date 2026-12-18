// Share-clip timeline math (ticket 09). Pure functions, no browser needed,
// so node tests can check every beat and the 30-second cap.
//
// The clip is made entirely in the browser from the same AudioBuffers the
// page already holds: the "before" buffer is the app's own muffled level
// buffer, the "after" buffer is the app's own fixed-sentence buffer. Nothing
// is uploaded or stored; these helpers only compute timings.

export const CLIP_W = 1080;
export const CLIP_H = 1920;
export const CLIP_MAX_TOTAL = 30; // hard cap, seconds

const LEAD = 0.4; // quiet frame before the first beat
const GAP = 0.35; // pause between beats
const SUGGESTION = 3.0; // the "try saying" beat, silent
const END = 2.4; // "Half Heard / half-heard.vercel.app" card
const AUDIO_PRE = 0.5; // keep this much before the first word
const AUDIO_POST = 0.6; // and this much after the last word

export const CLIP_AUDIO_PRE = AUDIO_PRE;
export const CLIP_AUDIO_POST = AUDIO_POST;

// Trim a recording to just before its first word to just after its last,
// so long silences at the edges don't eat the 30-second budget.
export function trimWordsSpan(words, bufferDuration) {
  if (!Array.isArray(words) || words.length === 0) return null;
  if (typeof bufferDuration !== "number" || !(bufferDuration > 0)) return null;
  const first = words[0].start;
  const last = words[words.length - 1].end;
  const offset = Math.max(0, first - AUDIO_PRE);
  const end = Math.min(bufferDuration, last + AUDIO_POST);
  if (!(end - offset > 0.15)) return null;
  return { offset, duration: end - offset };
}

// Beat list for the three beats plus the end card. Returns { tooLong: true }
// if the recordings cannot fit in 30 seconds even with the pauses squeezed.
export function buildClipTimeline(beforeSpan, afterSpan) {
  if (!beforeSpan || !afterSpan) return null;
  let lead = LEAD;
  let gap = GAP;
  let sug = SUGGESTION;
  let end = END;
  const total = () =>
    lead + beforeSpan.duration + gap + sug + gap + afterSpan.duration + gap + end;
  if (total() > CLIP_MAX_TOTAL) {
    sug = Math.min(sug, 2.2);
    end = Math.min(end, 2.0);
  }
  if (total() > CLIP_MAX_TOTAL) gap = 0.25;
  if (total() > CLIP_MAX_TOTAL) {
    lead = 0.2;
    gap = 0.2;
    sug = Math.min(sug, 1.8);
    end = Math.min(end, 1.6);
  }
  if (total() > CLIP_MAX_TOTAL) return { tooLong: true };
  const before = {
    kind: "before",
    start: lead,
    duration: beforeSpan.duration,
    offset: beforeSpan.offset,
  };
  const suggestion = {
    kind: "suggestion",
    start: before.start + before.duration + gap,
    duration: sug,
  };
  const after = {
    kind: "after",
    start: suggestion.start + suggestion.duration + gap,
    duration: afterSpan.duration,
    offset: afterSpan.offset,
  };
  const endCard = {
    kind: "end",
    start: after.start + after.duration + gap,
    duration: end,
  };
  return {
    beats: [before, suggestion, after, endCard],
    total: endCard.start + endCard.duration,
  };
}

// Beat that is playing at time t (the last beat whose start has passed).
export function beatAt(beats, t) {
  let current = beats[0];
  for (const b of beats) {
    if (t >= b.start) current = b;
    else break;
  }
  return current;
}
