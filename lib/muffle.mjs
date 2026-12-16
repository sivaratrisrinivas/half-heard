// Word-edge matching, muffle windows, fades and loudness match.

export const M350_PAD = 0.03; // 30 ms on each side of a lost word's Scribe edge
export const M350_FADE = 0.04;

function normToken(word) {
  return String(word).toLowerCase().replace(/[^a-z0-9']/g, "");
}

// British and American spellings accepted for a lost word
// (neighbour/neighbor, analyse/analyze, ...).
function wordForms(word) {
  const base = normToken(word);
  const forms = new Set([base]);
  const add = (s) => forms.add(s);
  if (base.endsWith("our")) add(base.slice(0, -3) + "or");
  if (base.endsWith("or")) add(base.slice(0, -2) + "our");
  if (base.endsWith("yse")) add(base.slice(0, -3) + "yze");
  if (base.endsWith("yze")) add(base.slice(0, -3) + "yse");
  if (base.endsWith("ise")) add(base.slice(0, -3) + "ize");
  if (base.endsWith("ize")) add(base.slice(0, -3) + "ise");
  return forms;
}

function formsMatch(a, b) {
  for (const f of a) if (b.has(f)) return true;
  return false;
}

// Indices of transcribed words that match the handwritten lost-word list.
export function lostWordIndices(words, lostWords) {
  const wanted = lostWords.map(wordForms);
  const indices = [];
  words.forEach((w, i) => {
    const forms = wordForms(w.word);
    if (wanted.some((wf) => formsMatch(forms, wf))) indices.push(i);
  });
  return indices;
}

// Which lost words were found in the transcript and which were not.
export function lostWordReport(words, lostWords) {
  const transcript = words.map((w) => wordForms(w.word));
  const found = [];
  const missing = [];
  for (const lw of lostWords) {
    const forms = wordForms(lw);
    if (transcript.some((tf) => formsMatch(forms, tf))) found.push(lw);
    else missing.push(lw);
  }
  return { indices: lostWordIndices(words, lostWords), found, missing };
}

// Final edge rule (ticket 02 ear test, 16 Dec 2026): start from Scribe's own
// start and end for each lost word, add 30 ms on each side, and never go past
// the Scribe start/end of the word beside it. No quiet-point snapping.
export function muffleWindows(words, indices, duration) {
  const raw = [];
  for (const i of indices) {
    const w = words[i];
    const prevEnd = i > 0 ? words[i - 1].end : 0;
    const nextStart = i < words.length - 1 ? words[i + 1].start : duration;
    const start = Math.max(0, prevEnd, w.start - M350_PAD);
    const end = Math.min(duration, nextStart, w.end + M350_PAD);
    if (end > start) raw.push({ start, end, word: w.word });
  }
  raw.sort((a, b) => a.start - b.start);
  const merged = [];
  for (const win of raw) {
    const last = merged[merged.length - 1];
    if (last && win.start <= last.end) {
      last.end = Math.max(last.end, win.end);
      last.words = [...last.words, win.word];
    } else {
      merged.push({ ...win, words: [win.word] });
    }
  }
  return merged;
}

function rms(samples, start, end) {
  let sum = 0;
  for (let i = start; i < end; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / Math.max(1, end - start));
}

// Mix the filtered copy into the original inside each window, with 40 ms
// fades and loudness matched to the original segment.
export function applyMuffle(original, filtered, windows, sampleRate) {
  const out = Float32Array.from(original);
  const fadeLen = Math.max(1, Math.round(sampleRate * M350_FADE));
  for (const win of windows) {
    const start = Math.max(0, Math.round(win.start * sampleRate));
    const end = Math.min(original.length, Math.round(win.end * sampleRate));
    const len = end - start;
    if (len <= 0) continue;
    const origRms = rms(original, start, end);
    const filtRms = rms(filtered, start, end);
    const gain = filtRms > 1e-9 ? origRms / filtRms : 1;
    for (let i = 0; i < len; i++) {
      const pos = i;
      const edge = Math.min(1, pos / fadeLen, (len - 1 - pos) / fadeLen);
      const fade = Math.max(0, edge);
      out[start + i] = original[start + i] * (1 - fade) + filtered[start + i] * gain * fade;
    }
  }
  return out;
}
