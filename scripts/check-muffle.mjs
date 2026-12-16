// Numeric checks for the m-350 filter and comparison with the approved m-350.mp3.
// Usage: node scripts/check-muffle.mjs [groq-json-path]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import {
  M350_CUTOFF,
  M350_Q_DB,
  cascadeMagnitude,
  filterSamples,
} from "../lib/biquad.mjs";
import { applyMuffle, lostWordIndices, muffleWindows } from "../lib/muffle.mjs";

const SR = 48000;
const LOST = ["grab", "scissors", "drawer", "dotted"];

function decode(file) {
  const buf = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", file, "-ac", "1", "-ar", String(SR), "-f", "f32le", "-"],
    { maxBuffer: 1 << 28 },
  );
  const copy = new Uint8Array(buf.length);
  copy.set(buf);
  return new Float32Array(copy.buffer);
}

function db(x) {
  return 20 * Math.log10(Math.max(1e-12, x));
}

// 1. Frequency response of the 4-section Web Audio chain vs ideal 8th-order Butterworth.
console.log("Filter response (sampleRate 48000, cutoff 350 Hz):");
console.log("freq(Hz)  chain(dB)  ideal 8th-order Butterworth(dB)  diff(dB)");
const freqs = [50, 100, 200, 250, 300, 350, 500, 700, 1000, 2000, 4000, 8000];
for (const f of freqs) {
  const chain = cascadeMagnitude(SR, M350_CUTOFF, M350_Q_DB, f);
  const ideal = 1 / Math.sqrt(1 + Math.pow(f / M350_CUTOFF, 16));
  console.log(
    `${String(f).padStart(7)}  ${db(chain).toFixed(2).padStart(9)}  ${db(ideal).toFixed(2).padStart(31)}  ${(db(chain) - db(ideal)).toFixed(3).padStart(8)}`,
  );
}
const allSame = cascadeMagnitude(SR, M350_CUTOFF, [-3.01, -3.01, -3.01, -3.01], 350);
console.log(`At 350 Hz: correct cascade ${db(cascadeMagnitude(SR, M350_CUTOFF, M350_Q_DB, 350)).toFixed(2)} dB; four identical 0.707 Q sections ${db(allSame).toFixed(2)} dB`);

// 2. Render the muffle on the original recording with Groq timings, compare to m-350.mp3.
const groqPath = process.argv[2] ?? ".voice-test/ticket02/a-sentence.json";
if (!fs.existsSync(groqPath)) {
  console.log(`\nNo Groq timings at ${groqPath}; skipping comparison with m-350.mp3.`);
  process.exit(0);
}
const groq = JSON.parse(fs.readFileSync(groqPath, "utf8"));
const original = decode(".voice-test/recordings/a-sentence.m4a");
const approved = decode(".voice-test/method-m/m-350.mp3");
const words = groq.words.map((w) => ({ word: w.word, start: w.start, end: w.end }));
const duration = original.length / SR;
const filtered = filterSamples(original, SR, M350_CUTOFF, M350_Q_DB);
const indices = lostWordIndices(words, LOST);
const windows = muffleWindows(words, indices, duration);
const ours = applyMuffle(original, filtered, windows, SR);

function hfRatio(samples, start, end) {
  let sum = 0;
  let diff = 0;
  for (let i = start + 1; i < end; i++) {
    sum += samples[i] * samples[i];
    const d = samples[i] - samples[i - 1];
    diff += d * d;
  }
  return Math.sqrt(diff / Math.max(1, sum));
}

function bandCompare(label, start, end) {
  const n = Math.min(ours.length, approved.length);
  let corr = 0;
  let a2 = 0;
  let b2 = 0;
  let diff2 = 0;
  const lo = Math.max(0, Math.round(start * SR));
  const hi = Math.min(n, Math.round(end * SR));
  for (let i = lo; i < hi; i++) {
    corr += ours[i] * approved[i];
    a2 += ours[i] * ours[i];
    b2 += approved[i] * approved[i];
    const d = ours[i] - approved[i];
    diff2 += d * d;
  }
  const r = corr / Math.sqrt(Math.max(1e-12, a2 * b2));
  const snr = 10 * Math.log10(a2 / Math.max(1e-12, diff2));
  console.log(
    `${label.padEnd(12)} ours HF proxy ${hfRatio(ours, lo, hi).toFixed(4)} | m-350 HF proxy ${hfRatio(approved, lo, hi).toFixed(4)} | corr ${r.toFixed(3)} | SNR ${snr.toFixed(1)} dB`,
  );
}

console.log("\nOur render vs approved m-350.mp3 (Groq snapped word edges):");
console.log("Windows:", windows.map((w) => `${w.word}:${w.start.toFixed(2)}-${w.end.toFixed(2)}`).join(" "));
for (const w of windows) {
  bandCompare(`lost ${w.words.join("+")}`, w.start, w.end);
}
const firstLost = windows[0].start;
const lastLost = windows[windows.length - 1].end;
bandCompare("kept before", 0.2, Math.max(0.21, firstLost - 0.05));
bandCompare("kept middle", windows[0].end + 0.05, windows[1].start - 0.05);
bandCompare("kept after", lastLost + 0.05, duration - 0.05);
