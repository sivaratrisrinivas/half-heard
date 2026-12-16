// Ticket 02 final clips: muffle the 10 saved recordings with the saved Scribe
// results, the final edge rule (Scribe start/end ±30 ms, clamped to the words
// beside them) and the approved m-350 filter. No API calls — everything comes
// from .voice-test/ticket02/.
// Usage: node scripts/make-final-clips.mjs   -> final-v2/01..10.mp3
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { encodeWav, parseWav } from "../lib/wav.mjs";
import { M350_CUTOFF, M350_Q_DB, filterSamples } from "../lib/biquad.mjs";
import { applyMuffle, lostWordReport, muffleWindows } from "../lib/muffle.mjs";

const SRC = ".voice-test/ticket02";
const SCRIBE = path.join(SRC, "experiments", "F");
const OUT = path.join(SRC, "final-v2");
const TMP = "/tmp/claude-1000/s/301452119733/scratchpad/final-wav-v2";
const HF_HZ = 500; // "high sounds" = energy above this
const IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

const LOST = {
  "test-01": ["grab", "scissors", "drawer", "dotted"],
  "test-02": ["skim", "passage", "jot", "gist"],
  "test-03": ["swap", "worksheets", "neighbour", "underline"],
  "test-04": ["worksheet", "passage"],
  "test-05": ["sketch", "diagram"],
  "test-06": ["analyse", "experiment"],
  "test-07": ["jot", "gist", "pad"],
  "test-08": ["snip", "strap", "swap", "seats"],
  "test-09": ["circle", "nouns", "verbs"],
  "test-10": ["worksheet"],
};

// Scribe misheard sentence 08 as "Snip the strap and swab sweat seeds."
// Srinivas corrected the text by hand; keep Scribe's timings:
// "swab sweat" read as one word "swap" (3.00–4.18), "seeds" as "seats".
function fixWords(id, words) {
  if (id !== "test-08") return words;
  const i = words.findIndex((w) => w.word.toLowerCase().startsWith("swab"));
  const j = words.findIndex((w) => w.word.toLowerCase().startsWith("sweat"));
  const k = words.findIndex((w) => w.word.toLowerCase().startsWith("seeds"));
  const out = words.slice();
  out[i] = { word: "swap", start: out[i].start, end: out[j].end };
  out.splice(j, 1);
  const kk = k > j ? k - 1 : k;
  out[kk] = { word: "seats", start: out[kk].start, end: out[kk].end };
  return out;
}

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9']/g, "");

// In-place radix-2 FFT with bit-reversal (iterative Cooley–Tukey).
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size *= 2) {
    const half = size >> 1;
    const ang = (-2 * Math.PI) / size;
    for (let i = 0; i < n; i += size) {
      for (let j = 0; j < half; j++) {
        const wr = Math.cos(ang * j);
        const wi = Math.sin(ang * j);
        const ar = re[i + j];
        const ai = im[i + j];
        const br = re[i + j + half];
        const bi = im[i + j + half];
        const vr = br * wr - bi * wi;
        const vi = br * wi + bi * wr;
        re[i + j] = ar + vr;
        im[i + j] = ai + vi;
        re[i + j + half] = ar - vr;
        im[i + j + half] = ai - vi;
      }
    }
  }
}

// Energy (sum of squared magnitude) above HF_HZ, Hann-windowed FFT.
function hfEnergy(samples, sampleRate) {
  let n = 1;
  while (n < samples.length) n *= 2;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const L = samples.length;
  for (let i = 0; i < L; i++) {
    re[i] = samples[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (L - 1)));
  }
  fft(re, im);
  const binHz = sampleRate / n;
  const from = Math.ceil(HF_HZ / binHz);
  let sum = 0;
  for (let k = from; k < n / 2; k++) sum += re[k] * re[k] + im[k] * im[k];
  return sum;
}

fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

const rows = [];

for (const i of IDS) {
  const id = `test-${String(i).padStart(2, "0")}`;
  const wav = parseWav(fs.readFileSync(path.join(SRC, `${id}.wav`)));
  const scribe = JSON.parse(fs.readFileSync(path.join(SCRIBE, `${id}.json`), "utf8"));
  const raw = fixWords(
    id,
    scribe.words.map((w) => ({ word: w.word, start: w.start, end: w.end })),
  );

  const report = lostWordReport(raw, LOST[id]);
  const windows = muffleWindows(raw, report.indices, wav.duration);

  const filtered = filterSamples(wav.samples, wav.sampleRate, M350_CUTOFF, M350_Q_DB);
  const out = applyMuffle(wav.samples, filtered, windows, wav.sampleRate);

  rows.push({ num: i, id, raw, words: raw, windows, report, wav, out });

  const wavPath = path.join(TMP, `${String(i).padStart(2, "0")}.wav`);
  fs.writeFileSync(wavPath, encodeWav(out, wav.sampleRate));

  // Same comfortable volume for every clip, then MP3.
  execFileSync("ffmpeg", [
    "-v", "error", "-y",
    "-i", wavPath,
    "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
    "-ar", "44100", "-b:a", "160k",
    path.join(OUT, `${String(i).padStart(2, "0")}.mp3`),
  ]);
}

const t = (x) => x.toFixed(2);

console.log(`High sounds = energy above ${HF_HZ} Hz inside the final muffle window (Hann FFT), before vs after.`);
console.log("");
console.log("| # | Lost word | Scribe time | Final muffle window | High sounds dropped |");
console.log("|---|---|---|---|---|");
for (const r of rows) {
  for (const win of r.windows) {
    const scribeTimes = win.words
      .map((w) => {
        const m = r.raw.find((rw) => norm(rw.word) === norm(w));
        return m ? `${t(m.start)}–${t(m.end)}` : "?";
      })
      .join(", ");
    const lo = Math.round(win.start * r.wav.sampleRate);
    const hi = Math.min(r.out.length, Math.round(win.end * r.wav.sampleRate));
    const before = hfEnergy(r.wav.samples.slice(lo, hi), r.wav.sampleRate);
    const after = hfEnergy(r.out.slice(lo, hi), r.wav.sampleRate);
    const drop = before > 0 && after > 0 ? 10 * Math.log10(before / after) : Infinity;
    console.log(
      `| ${r.num} | ${win.words.join(", ")} | ${scribeTimes} | ${t(win.start)}–${t(win.end)} | ${drop === Infinity ? "∞ (no high energy left)" : drop.toFixed(1) + " dB"} |`,
    );
  }
  if (r.report.missing.length) console.log(`| ${r.num} | NOT FOUND: ${r.report.missing.join(", ")} | | | |`);
}
console.log("");
console.log(`Clips written to ${OUT}/ (loudnorm I=-16, MP3 160k, 44.1 kHz).`);
