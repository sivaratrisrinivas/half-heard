// Ticket 09 share-clip tests. No ElevenLabs or Fireworks calls: both saved
// examples only (the test also fails if any /api/ request is made).
//
// Part 1 checks the timeline math in node.
// Part 2 opens the page in headless Chromium (Playwright), walks both saved
// examples to the Compare screen, makes the clip through the real UI, saves
// the download, and checks the file with ffprobe/ffmpeg:
//   - both a video stream (1080x1920) and an audio stream are present
//   - duration is under 30 s and matches the planned timeline
//   - each beat's audio matches its source recording by waveform correlation
//     and both beats sit at the same offset on the timeline
//   - the video switches to the "now" layout exactly when the after audio
//     starts (audio-video sync), and frames change across the blur moments
//   - the text and end beats are silent, the before/after beats have sound
//   - a muffled word really has almost no energy above 500 Hz while a clear
//     word in the same beat does (the muffle is in the file)
//   - Cancel stops the export and leaves Compare on screen untouched
// Part 3 injects faults (cut-off, silent, audio clock stopped, hidden tab,
// undecodable audio) and checks the page never offers a bad clip, makes it
// again once by itself, and says what to do after two failures.
// Sample clips are saved in .voice-test/share-clip-samples/ (git-ignored).
// The exported MP4 is fragmented with no seek index: every decode below
// reads from the start (ffmpeg -ss input seeking on it is inaccurate).
//
// Usage: node scripts/test-share-clip.mjs
import { spawn, spawnSync, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import {
  CLIP_MAX_TOTAL,
  beatAt,
  buildClipTimeline,
  trimWordsSpan,
} from "../lib/share-clip.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, ".voice-test", "share-clip-samples");
const PORT = 3419;

let passed = 0;
let failed = 0;
function ok(name, cond, extra = "") {
  if (cond) {
    passed++;
    console.log(`  ok   ${name}`);
  } else {
    failed++;
    console.error(`  FAIL ${name}${extra ? " — " + extra : ""}`);
  }
}

// ---------------------------------------------------------------- Part 1
console.log("Part 1: timeline math");

// Spans from lib/saved-examples.ts and the public mp3 durations
// (ffprobe: stomach before 12.437 s, after 12.864 s; scissors before
// 10.896 s, after 6.272 s).
const STOMACH_BEFORE = {
  words: [
    { word: "Srinivas", start: 2.22, end: 3.02 },
    { word: "tablet.", start: 10.5, end: 11.08 },
  ],
  dur: 12.437347,
};
const STOMACH_AFTER = {
  words: [
    { word: "Srinivas", start: 2.36, end: 3.14 },
    { word: "medicine.", start: 10.32, end: 10.88 },
  ],
  dur: 12.864014,
};
const SCISSORS_BEFORE = {
  words: [
    { word: "Could", start: 2.1, end: 2.82 },
    { word: "line", start: 8.22, end: 8.66 },
  ],
  dur: 10.896,
};
const SCISSORS_AFTER = {
  words: [
    { word: "Take", start: 1.94, end: 2.22 },
    { word: "line.", start: 4.7, end: 5.02 },
  ],
  dur: 6.271995,
};

const sb = trimWordsSpan(STOMACH_BEFORE.words, STOMACH_BEFORE.dur);
const sa = trimWordsSpan(STOMACH_AFTER.words, STOMACH_AFTER.dur);
const cb = trimWordsSpan(SCISSORS_BEFORE.words, SCISSORS_BEFORE.dur);
const ca = trimWordsSpan(SCISSORS_AFTER.words, SCISSORS_AFTER.dur);
ok("stomach before span", Math.abs(sb.offset - 1.72) < 0.001 && Math.abs(sb.duration - 9.96) < 0.001);
ok("stomach after span", Math.abs(sa.offset - 1.86) < 0.001 && Math.abs(sa.duration - 9.62) < 0.001);
ok("scissors before span", Math.abs(cb.offset - 1.6) < 0.001 && Math.abs(cb.duration - 7.66) < 0.001);
ok("scissors after span", Math.abs(ca.offset - 1.44) < 0.001 && Math.abs(ca.duration - 4.18) < 0.001);

const tlStomach = buildClipTimeline(sb, sa);
const tlScissors = buildClipTimeline(cb, ca);
ok("stomach clip total", Math.abs(tlStomach.total - 26.43) < 0.01, String(tlStomach.total));
ok("scissors clip total", Math.abs(tlScissors.total - 18.69) < 0.01, String(tlScissors.total));
ok("stomach under 30 s", tlStomach.total <= CLIP_MAX_TOTAL);
ok("scissors under 30 s", tlScissors.total <= CLIP_MAX_TOTAL);
ok(
  "beat order",
  tlStomach.beats.map((b) => b.kind).join(",") === "before,suggestion,after,end",
);
ok(
  "beats do not overlap",
  tlStomach.beats.every((b, i, arr) => i === 0 || b.start >= arr[i - 1].start + arr[i - 1].duration - 1e-9),
);
ok(
  "beatAt picks the right beat",
  beatAt(tlStomach.beats, 0).kind === "before" &&
    beatAt(tlStomach.beats, 10.9).kind === "suggestion" &&
    beatAt(tlStomach.beats, 15).kind === "after" &&
    beatAt(tlStomach.beats, 25).kind === "end",
);
const tooLong = buildClipTimeline({ offset: 0, duration: 15 }, { offset: 0, duration: 15 });
ok("over 30 s is refused", tooLong && tooLong.tooLong === true);
ok("missing span is refused", buildClipTimeline(null, sa) === null);

// ---------------------------------------------------------------- Part 2
console.log("Part 2: browser export of both saved examples");

// IMPORTANT: never use ffmpeg input seeking (-ss before -i) on the exported
// clip. Its fragmented MP4 has no seek index, and input seeking lands
// inaccurately (measured: decoded audio ~0.3 s off), silently corrupting
// any check built on it. Everything below decodes the whole file once from
// the start and slices in JS.

// Decode a whole file to 16 kHz mono PCM floats, optionally filtered.
function decodeFull(file, af = "") {
  const args = ["-hide_banner", "-loglevel", "error", "-i", file];
  if (af) args.push("-af", af);
  args.push("-ar", "16000", "-ac", "1", "-f", "f32le", "-");
  const res = spawnSync("ffmpeg", args, { maxBuffer: 128 * 1024 * 1024 });
  return new Float32Array(Buffer.from(res.stdout).buffer, 0, Math.floor(res.stdout.length / 4));
}

// RMS level in dB of a window of decoded PCM (null if out of range).
function rmsDb(pcm, ss, dur) {
  const start = Math.round(ss * 16000);
  const len = Math.round(dur * 16000);
  if (!(dur > 0) || start < 0 || start + len > pcm.length) return null;
  let sum = 0;
  for (let i = start; i < start + len; i++) sum += pcm[i] * pcm[i];
  const rms = Math.sqrt(sum / len);
  return rms > 0 ? 20 * Math.log10(rms) : -120;
}

// Waveform cosine alignment of clip vs source around a beat. Returns the
// src-minus-clip time offset with the best cosine. Waveform correlation
// (not envelope) is needed here: speech envelopes are smooth enough that
// a wrong 0.15 s shift still scores ~0.99, while the waveform pins the
// position (correct source ~0.85–0.99, wrong content ~0.15).
// k is the raw index shift between the two decoded windows (src[i + k]
// aligns with clip[i]); the windows are cut so the beat's audio sits near
// the start of both, so the true k is within ±maxLagSec of 0.
function alignWave(clip, src, clipT0, srcT0, maxLagSec) {
  const refine = (kLo, kHi, step) => {
    let best = { c: -2, k: kLo };
    for (let k = kLo; k <= kHi; k += step) {
      let dot = 0;
      let nc = 0;
      let ns = 0;
      let n = 0;
      for (let i = 500; i + 500 < clip.length; i += 8) {
        const j = i + k;
        if (j >= 0 && j + 500 < src.length) {
          dot += clip[i] * src[j];
          nc += clip[i] * clip[i];
          ns += src[j] * src[j];
          n++;
        }
      }
      if (n > 200 && nc > 0 && ns > 0) {
        const c = dot / Math.sqrt(nc * ns);
        if (c > best.c) best = { c, k };
      }
    }
    return best;
  };
  const maxLag = Math.round(maxLagSec * 16000);
  const coarse = refine(-maxLag, maxLag, 64);
  const fine = refine(coarse.k - 64, coarse.k + 64, 1);
  return { c: fine.c, srcMinusClip: fine.k / 16000 + (srcT0 - clipT0) };
}

// Where a beat's audio actually sits in the exported clip, matched against
// the source recording it must contain by waveform correlation. The
// recorder writes the whole timeline a fixed ~0.18 s after the plan; every
// time check re-centres on the measured beat position.
function measureDelta(clipPcm, srcPcm, srcOffset, plannedBeatStart, beatDur) {
  const srcT0 = Math.max(0, srcOffset - 1.0);
  const clipT0 = Math.max(0, plannedBeatStart - 1.0);
  const n = Math.round((beatDur + 2.0) * 16000);
  const s0 = Math.round(srcT0 * 16000);
  const c0 = Math.round(clipT0 * 16000);
  const src = srcPcm.subarray(s0, Math.min(srcPcm.length, s0 + n));
  const clip = clipPcm.subarray(c0, Math.min(clipPcm.length, c0 + n));
  const r = alignWave(clip, src, clipT0, srcT0, 1.5);
  const beatStartFile = srcOffset - r.srcMinusClip;
  return {
    delta: beatStartFile - plannedBeatStart,
    corr: r.c,
    beatStart: beatStartFile,
  };
}

// A small gray frame at time t, decoded from the start and selected by
// timestamp (no input seek; see the note above).
function rawGrayFrame(file, t) {
  const res = spawnSync(
    "ffmpeg",
    [
      "-hide_banner", "-loglevel", "error", "-i", file,
      "-vf", `select=gte(t\\,${t.toFixed(3)}),scale=270:480`,
      "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-",
    ],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  return res.stdout;
}

// When the video switches from one beat's layout to the next, by scanning
// consecutive small gray frames around a planned boundary and finding the
// first big change. Used to check that the video switches beats exactly
// when the audio for the new beat starts (audio-video sync).
function videoBoundary(file, planned, dur) {
  const win = 0.8;
  const t0 = Math.max(0.1, planned - win);
  const t1 = Math.min(dur - 0.05, planned + win);
  const step = 0.05;
  let prev = rawGrayFrame(file, t0);
  for (let t = t0 + step; t <= t1; t += step) {
    const f = rawGrayFrame(file, t);
    const d = frameDiff(prev, f);
    if (d !== null && d > 4) return t;
    prev = f;
  }
  return null;
}

function frameDiff(a, b) {
  if (!a || !b || a.length === 0 || a.length !== b.length) return null;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}

async function waitForServer(url, ms) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    try {
      const r = await fetch(url);
      if (r.ok) return true;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

// Launch Chromium ourselves on a debug port and connect Playwright over CDP.
// (chromium.launch's --remote-debugging-pipe can die in constrained
// environments; a port is the robust path. Retries cover occasional early
// zygote fork failures under sandboxing.)
// HH_CHROMIUM_LIB_DIR (optional) is added to LD_LIBRARY_PATH for machines
// where Chromium's NSS/NSPR libraries are not installed system-wide.
async function launchBrowser(chromium) {
  const exe = process.env.HH_CHROMIUM_EXE || chromium.executablePath();
  const libPath = [process.env.HH_CHROMIUM_LIB_DIR, process.env.LD_LIBRARY_PATH]
    .filter(Boolean)
    .join(":");
  const env = libPath ? { ...process.env, LD_LIBRARY_PATH: libPath } : process.env;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hh-clip-cdp-"));
    const proc = spawn(
      exe,
      [
        "--headless",
        "--no-sandbox",
        "--disable-gpu",
        "--disable-crashpad",
        "--remote-debugging-port=0",
        `--user-data-dir=${dir}`,
        "about:blank",
      ],
      { env },
    );
    let err = "";
    proc.stderr.on("data", (d) => (err += d));
    let exited = false;
    proc.on("exit", () => (exited = true));
    const ws = await new Promise((resolve) => {
      const iv = setInterval(() => {
        const m = /DevTools listening on (ws:\/\/\S+)/.exec(err);
        if (m) {
          clearInterval(iv);
          resolve(m[1]);
        }
      }, 100);
      setTimeout(() => {
        clearInterval(iv);
        resolve(null);
      }, 10000);
    });
    if (ws) {
      try {
        const browser = await chromium.connectOverCDP(ws);
        return { browser, proc };
      } catch (e) {
        console.error(`  info browser connect attempt ${attempt} failed: ${e}`);
        proc.kill();
      }
    } else {
      console.error(
        `  info browser attempt ${attempt} produced no endpoint${exited ? " (exited)" : ""}: ${err.split("\n")[0] ?? ""}`,
      );
      proc.kill();
    }
  }
  throw new Error("Chromium would not start with a debug port");
}

fs.mkdirSync(OUT, { recursive: true });

const server = spawn("npm", ["run", "dev", "--", "--port", String(PORT)], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
  detached: true, // own process group, so the kill below reaches next dev too
});
let serverLog = "";
server.stdout.on("data", (d) => (serverLog += d));
server.stderr.on("data", (d) => (serverLog += d));

let browser;
let browserProc;
let exitCode = 0;
try {
  const up = await waitForServer(`http://localhost:${PORT}/`, 90000);
  if (!up) throw new Error("dev server did not start:\n" + serverLog.slice(-2000));

  const { browser: b, proc: bp } = await launchBrowser(chromium);
  browser = b;
  browserProc = bp;
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 1000 } });
  const page = await context.newPage();
  const apiCalls = [];
  const pageErrors = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith("/api/")) apiCalls.push(u.pathname);
  });
  page.on("pageerror", (e) => pageErrors.push(String(e)));

  await page.goto(`http://localhost:${PORT}/`, { waitUntil: "load" });
  // Let React finish hydrating so the first click is handled.
  await page.waitForTimeout(700);

  async function goToCompareFromHear() {
    await page.getByRole("button", { name: "Make it simpler" }).click({ timeout: 60000 });
    await page.getByRole("button", { name: "Hear the new version" }).click({ timeout: 15000 });
    await page.getByRole("button", { name: "Play both" }).waitFor({ timeout: 15000 });
  }

  async function makeAndDownload(label) {
    await page.getByRole("button", { name: "Share clip" }).click();
    await page.getByText("It contains your voice").waitFor({ timeout: 5000 });
    ok(`${label}: says the clip contains your voice`, true);
    await page.getByRole("button", { name: "Make the clip" }).click();
    await page.getByText(/Making the clip…/).waitFor({ timeout: 5000 });
    ok(`${label}: progress is shown while making`, true);
    // Two tries of a 26 s clip plus checks can take over a minute.
    const shown = await page
      .locator("video.clip-preview")
      .waitFor({ state: "visible", timeout: 150000 })
      .then(() => true)
      .catch(() => false);
    const state = await page.evaluate(() => {
      const b = document.querySelector(".share-block");
      return { attempts: b?.getAttribute("data-clip-attempts") ?? "", text: b?.textContent?.slice(0, 200) ?? "" };
    });
    console.log(`  info ${label} attempts: ${JSON.stringify(state.attempts)}`);
    if (!shown) throw new Error(`${label}: no preview. Page shows: ${JSON.stringify(state)}`);
    ok(`${label}: preview video shown before download`, true);
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 15000 }),
      page.locator("a.primary[download]").click(),
    ]);
    const suggested = download.suggestedFilename();
    const file = path.join(OUT, `${label}${path.extname(suggested)}`);
    await download.saveAs(file);
    return { file, suggested };
  }

  // --- Saved example 1: scissors ("Hear an example" opens it first)
  await page.getByRole("button", { name: "Hear an example" }).click();
  await page.getByRole("button", { name: "Make it simpler" }).waitFor({ timeout: 60000 });
  await goToCompareFromHear();

  // Cancel test first: start making, cancel, Compare must stay safe.
  await page.getByRole("button", { name: "Share clip" }).click();
  await page.getByRole("button", { name: "Make the clip" }).click();
  await page.getByRole("button", { name: "Cancel" }).waitFor({ timeout: 5000 });
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Make the clip" }).waitFor({ timeout: 5000 });
  ok(
    "cancel returns to the panel and keeps Compare on screen",
    await page.getByRole("button", { name: "Play both" }).isVisible(),
  );
  await page.getByRole("button", { name: "Not now" }).click();

  const scissors = await makeAndDownload("scissors");
  console.log(`  info scissors file: ${scissors.suggested}`);
  await page.getByRole("button", { name: "Back" }).click();

  // --- Saved example 2: stomach ache (Compare's "Another example")
  await page.getByRole("button", { name: "Another example" }).click();
  await page.getByRole("button", { name: "Make it simpler" }).waitFor({ timeout: 60000 });
  await goToCompareFromHear();
  const stomach = await makeAndDownload("stomach");
  console.log(`  info stomach file: ${stomach.suggested}`);

  // --- File checks
  const cases = [
    {
      label: "stomach",
      file: stomach.file,
      tl: tlStomach,
      beforeSrc: ["public/saved-example/stomach-before-beginner.mp3", sb],
      afterSrc: ["public/saved-example/stomach-after-beginner.mp3", sa],
      afterBeatStart: 14.06,
      suggestion: 10.71,
      end: 24.03,
      present: 1.2,
      // Check windows sit ~0.15 s inside each word, past the 40 ms muffle
      // fade and any edge in the pre-made file.
      muffledWord: ["stomach", 4.46 + 0.15, 0.24], // planned abs clip seconds, duration
      clearWord: ["class", 2.64 + 0.1, 0.24],
      muffledAfter: ["stomach", 14.06 + (5.38 - 1.86) + 0.15, 0.24],
      clearAfter: ["medicine", 14.06 + (10.32 - 1.86) + 0.15, 0.24],
      blur: 4.43, // planned blur moment of a lost word
      blurAfter: 14.06 + (5.38 - 1.86 - 0.03),
    },
    {
      label: "scissors",
      file: scissors.file,
      tl: tlScissors,
      beforeSrc: ["public/saved-example/a-sentence-beginner.mp3", cb],
      afterSrc: ["public/saved-example/scissors-after-beginner.mp3", ca],
      afterBeatStart: 11.76,
      suggestion: 8.41,
      end: 16.29,
      present: 1.0,
      muffledWord: ["scissors", 2.44 + 0.15, 0.24],
      clearWord: ["from", 0.4 + (4.0 - 1.6) + 0.15, 0.24],
      muffledAfter: ["scissors", 11.76 + (2.46 - 1.44) + 0.15, 0.24],
      clearAfter: ["this", 11.76 + (4.32 - 1.44) + 0.13, 0.18],
      blur: 1.83,
      blurAfter: 11.76 + (2.46 - 1.44 - 0.03),
    },
  ];

  for (const c of cases) {
    console.log(`  checking ${c.label} (${path.basename(c.file)})`);
    ok(`${c.label}: file exists and is not empty`, fs.existsSync(c.file) && fs.statSync(c.file).size > 50_000);
    const probe = JSON.parse(
      execFileSync(
        "ffprobe",
        ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", c.file],
        { encoding: "utf8" },
      ),
    );
    const v = probe.streams.find((s) => s.codec_type === "video");
    const a = probe.streams.find((s) => s.codec_type === "audio");
    const dur = Number(probe.format.duration);
    ok(`${c.label}: has a video stream`, !!v, JSON.stringify(probe.streams.map((s) => s.codec_type)));
    ok(`${c.label}: has an audio stream`, !!a, JSON.stringify(probe.streams.map((s) => s.codec_type)));
    ok(`${c.label}: 1080x1920`, !!v && v.width === 1080 && v.height === 1920, v ? `${v.width}x${v.height}` : "");
    ok(
      `${c.label}: video codec is MP4-family or WebM-family`,
      !!v && /h264|vp8|vp9|av1/.test(v.codec_name),
      v?.codec_name,
    );
    ok(
      `${c.label}: audio codec`,
      !!a && /aac|opus|vorbis|mp3/.test(a.codec_name),
      a?.codec_name,
    );
    ok(`${c.label}: duration ≤ 30 s`, dur <= 30.5, `${dur}s`);
    ok(
      `${c.label}: duration matches planned timeline`,
      Math.abs(dur - c.tl.total) <= 1.5,
      `file ${dur}s vs plan ${c.tl.total.toFixed(2)}s`,
    );

    // Decode once from the start (never input-seek; see decodeFull).
    const clipPcm = decodeFull(c.file);
    const clipHf = decodeFull(c.file, "highpass=f=500");
    const beforeSrcPcm = decodeFull(path.join(ROOT, c.beforeSrc[0]));
    const afterSrcPcm = decodeFull(path.join(ROOT, c.afterSrc[0]));

    // Re-centre every time check on where the beats really sit, matched
    // against the source recordings they must contain (see measureDelta).
    const before = measureDelta(
      clipPcm,
      beforeSrcPcm,
      c.beforeSrc[1].offset,
      c.tl.beats[0].start,
      c.tl.beats[0].duration,
    );
    ok(
      `${c.label}: before beat matches its source recording`,
      before.corr > 0.6 && Math.abs(before.delta) <= 1.0,
      `corr ${before.corr.toFixed(2)}, delta ${before.delta.toFixed(2)}s`,
    );
    const after = measureDelta(
      clipPcm,
      afterSrcPcm,
      c.afterSrc[1].offset,
      c.afterBeatStart,
      c.tl.beats[2].duration,
    );
    ok(
      `${c.label}: after beat matches its source recording`,
      after.corr > 0.6 && Math.abs(after.delta) <= 1.0,
      `corr ${after.corr.toFixed(2)}, delta ${after.delta.toFixed(2)}s`,
    );
    ok(
      `${c.label}: both beats sit at the same offset on the timeline`,
      before.corr > 0.6 && after.corr > 0.6 && Math.abs(before.delta - after.delta) <= 0.08,
      `before ${before.delta.toFixed(3)}s vs after ${after.delta.toFixed(3)}s`,
    );
    // Direct audio-video sync check: the video must switch to the "now"
    // layout exactly when the after beat's audio starts.
    const vNow = videoBoundary(c.file, c.afterBeatStart, dur);
    ok(
      `${c.label}: video switches to "now" when the after audio starts (sync)`,
      vNow !== null && Math.abs(vNow - after.beatStart) <= 0.2,
      `video ${vNow === null ? "not found" : vNow.toFixed(2) + "s"} vs audio ${after.beatStart.toFixed(2)}s`,
    );
    // Each beat's own measured offset for its word windows.
    const Tb = (t) => t + before.delta;
    const Ta = (t) => t + after.delta;

    const present = rmsDb(clipPcm, Tb(c.present), 2.0);
    ok(`${c.label}: before beat has sound`, present !== null && present > -45, `${present} dB`);
    const sug = rmsDb(clipPcm, Tb(c.suggestion + 0.6), 1.8);
    ok(`${c.label}: simpler-sentence beat is silent`, sug !== null && sug < -45, `${sug} dB`);
    const end = rmsDb(clipPcm, Tb(c.end + 0.4), 1.2);
    ok(`${c.label}: end card is silent`, end !== null && end < -45, `${end} dB`);

    // Muffle present in the exported audio: a lost word's window must have
    // clearly less energy above 500 Hz than a clear word's window in the
    // same beat (the m-350 filter removes the fricatives; a word left
    // unmuffled would measure like the clear word, within ~2 dB). Words
    // with a long voiced body ("scissors") keep more of their level, so the
    // margin is 6 dB rather than the ~13 dB a fricative-heavy word shows.
    const muffledHf = rmsDb(clipHf, Tb(c.muffledWord[1]), c.muffledWord[2]);
    const clearHf = rmsDb(clipHf, Tb(c.clearWord[1]), c.clearWord[2]);
    ok(
      `${c.label}: muffled word "${c.muffledWord[0]}" (before) has little energy above 500 Hz`,
      muffledHf !== null && clearHf !== null && muffledHf < clearHf - 6,
      `muffled ${muffledHf} dB vs clear "${c.clearWord[0]}" ${clearHf} dB`,
    );
    const mAf = rmsDb(clipHf, Ta(c.muffledAfter[1]), c.muffledAfter[2]);
    const cAf = rmsDb(clipHf, Ta(c.clearAfter[1]), c.clearAfter[2]);
    ok(
      `${c.label}: muffled word "${c.muffledAfter[0]}" (after) has little energy above 500 Hz`,
      mAf !== null && cAf !== null && mAf < cAf - 6,
      `muffled ${mAf} dB vs clear "${c.clearAfter[0]}" ${cAf} dB`,
    );

    const f1 = rawGrayFrame(c.file, Tb(c.blur - 0.25));
    const f2 = rawGrayFrame(c.file, Tb(c.blur + 0.25));
    const diff = frameDiff(f1, f2);
    ok(
      `${c.label}: frame changes across the blur moment (${c.blur}s planned)`,
      diff !== null && diff > 2,
      `mean abs diff ${diff === null ? "null" : diff.toFixed(2)}`,
    );
    const fa1 = rawGrayFrame(c.file, Ta(c.blurAfter - 0.25));
    const fa2 = rawGrayFrame(c.file, Ta(c.blurAfter + 0.25));
    const diffA = frameDiff(fa1, fa2);
    ok(
      `${c.label}: frame changes across the after-beat blur moment (${c.blurAfter}s planned)`,
      diffA !== null && diffA > 2,
      `mean abs diff ${diffA === null ? "null" : diffA.toFixed(2)}`,
    );
    // Save the two frames next to the clip so they can be eyeballed.
    for (const [t, tag] of [
      [Tb(c.blur - 0.25), "sharp"],
      [Tb(c.blur + 0.25), "blurred"],
    ]) {
      spawnSync("ffmpeg", [
        "-y", "-hide_banner", "-loglevel", "error", "-i", c.file,
        "-vf", `select=gte(t\\,${Math.max(0, t).toFixed(3)})`, "-frames:v", "1",
        path.join(OUT, `${c.label}-${tag}.png`),
      ]);
    }
  }

  // --- Part 3: the clip is checked in the browser before it is offered.
  // Faults are injected per recording attempt (attempt 1, attempt 2):
  //   cutoff  — the recorder stops after 2 s (a cut-off clip)
  //   silent  — every sound reaching the clip is multiplied by zero
  //   stall   — the page's AudioContext is suspended as recording starts
  //             (the audio clock stops: the cause of the 6 s, no-audio file)
  //   hidden  — the tab reports hidden 1.5 s in
  // plus "undecodable": the browser can't decode its own clip's audio.
  console.log("Part 3: clip check, automatic retry, hidden tab");
  const faultScript = (cfg) => {
    window.__starts = 0;
    window.__ctxs = [];
    const AC = window.AudioContext;
    window.AudioContext = class extends AC {
      constructor(...a) {
        super(...a);
        window.__ctxs.push(this);
      }
    };
    const fault = () => cfg.faults[window.__starts - 1];
    const start = MediaRecorder.prototype.start;
    MediaRecorder.prototype.start = function (...a) {
      window.__starts++;
      const f = fault();
      const r = start.apply(this, a);
      if (f === "cutoff") setTimeout(() => this.state !== "inactive" && this.stop(), 2000);
      if (f === "stall") window.__ctxs.forEach((c) => c.suspend());
      if (f === "hidden")
        setTimeout(() => {
          window.__hidden = true;
          document.dispatchEvent(new Event("visibilitychange"));
        }, 1500);
      return r;
    };
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (target, ...rest) {
      if (fault() === "silent" && target instanceof MediaStreamAudioDestinationNode) {
        const g = this.context.createGain();
        g.gain.value = 0;
        connect.call(g, target);
        return connect.call(this, g, ...rest);
      }
      return connect.call(this, target, ...rest);
    };
    Object.defineProperty(Document.prototype, "hidden", {
      get: () => window.__hidden === true,
      configurable: true,
    });
    if (cfg.undecodable) {
      OfflineAudioContext.prototype.decodeAudioData = () =>
        Promise.reject(new DOMException("fake", "EncodingError"));
    }
  };

  async function faultRun(name, cfg) {
    const fctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 1000 } });
    const fp = await fctx.newPage();
    const errs = [];
    fp.on("pageerror", (e) => errs.push(String(e)));
    await fp.addInitScript(faultScript, cfg);
    await fp.goto(`http://localhost:${PORT}/`, { waitUntil: "load" });
    await fp.waitForTimeout(700);
    await fp.getByRole("button", { name: "Hear an example" }).click();
    // On a busy machine the audio can take over 400 ms to start; the page
    // then shows Play (its fallback for a blocked start). Tap it, as a user would.
    const simpler = fp.getByRole("button", { name: "Make it simpler" });
    const play = fp.getByRole("button", { name: "Play", exact: true });
    await simpler.or(play).first().waitFor({ timeout: 60000 });
    if (await play.isVisible()) await play.click();
    await simpler.click({ timeout: 60000 });
    await fp.getByRole("button", { name: "Hear the new version" }).click({ timeout: 15000 });
    await fp.getByRole("button", { name: "Share clip" }).click({ timeout: 15000 });
    await fp.getByRole("button", { name: "Make the clip" }).click();
    let sawRetry = false;
    const watch = setInterval(async () => {
      try {
        if (await fp.getByText(/Making the clip again/).count()) sawRetry = true;
      } catch {
        // page closed
      }
    }, 250);
    await fp.waitForFunction(
      () => document.querySelector("video.clip-preview") || document.querySelector(".share-block .message"),
      null,
      { timeout: 120000 },
    );
    clearInterval(watch);
    const r = await fp.evaluate(() => ({
      starts: window.__starts,
      preview: !!document.querySelector("video.clip-preview"),
      download: !!document.querySelector("a.primary[download]"),
      message: document.querySelector(".share-block .message")?.textContent ?? "",
      soundNote: document.querySelector(".sound-note")?.textContent ?? "",
    }));
    let file = null;
    if (r.download) {
      const [dl] = await Promise.all([fp.waitForEvent("download"), fp.locator("a.primary[download]").click()]);
      file = path.join(OUT, `fault-${name}${path.extname(dl.suggestedFilename())}`);
      await dl.saveAs(file);
    }
    await fctx.close();
    console.log(`  info ${name}: ${JSON.stringify({ ...r, sawRetry })}`);
    return { ...r, sawRetry, file, errs };
  }

  const probeFile = (file) => {
    const pr = JSON.parse(
      execFileSync("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file], {
        encoding: "utf8",
      }),
    );
    return {
      dur: Number(pr.format.duration),
      audio: pr.streams.some((x) => x.codec_type === "audio"),
    };
  };
  const FAILED_TWICE = "The clip didn't come out right. Keep this tab open and try again.";
  const neverOffered = (r) => !r.preview && !r.download;

  {
    const r = await faultRun("cutoff-twice", { faults: ["cutoff", "cutoff"] });
    ok("cut-off clip: made again once, by itself", r.starts === 2 && r.sawRetry, `starts ${r.starts}`);
    ok("cut-off clip: never offered", neverOffered(r));
    ok("cut-off clip: says to keep the tab open and try again", r.message.includes(FAILED_TWICE), r.message);
  }
  {
    const r = await faultRun("silent-twice", { faults: ["silent", "silent"] });
    ok("silent clip: made again once, by itself", r.starts === 2, `starts ${r.starts}`);
    ok("silent clip: never offered", neverOffered(r));
    ok("silent clip: says to keep the tab open and try again", r.message.includes(FAILED_TWICE), r.message);
  }
  {
    const r = await faultRun("fail-then-ok", { faults: ["cutoff"] });
    ok("one failure then success: second try offered", r.starts === 2 && r.preview && r.download, JSON.stringify(r));
    ok("one failure then success: no sound note", r.soundNote === "");
    const pf = r.file && probeFile(r.file);
    ok(
      "one failure then success: offered file is full length with sound",
      !!pf && pf.audio && Math.abs(pf.dur - tlScissors.total) <= 1.5,
      JSON.stringify(pf),
    );
  }
  {
    const r = await faultRun("two-failures", { faults: ["stall", "silent"] });
    ok("two failures (clock stops, then silent): tried exactly twice", r.starts === 2, `starts ${r.starts}`);
    ok("two failures: never offered", neverOffered(r));
    ok("two failures: says to keep the tab open and try again", r.message.includes(FAILED_TWICE), r.message);
    ok("two failures: Try again is there", /Try again/.test(r.message));
  }
  {
    const r = await faultRun("stall-then-ok", { faults: ["stall"] });
    ok("audio clock stops: caught, made again, offered", r.starts === 2 && r.preview, JSON.stringify(r));
    const pf = r.file && probeFile(r.file);
    ok(
      "audio clock stops: offered file is full length with sound",
      !!pf && pf.audio && Math.abs(pf.dur - tlScissors.total) <= 1.5,
      JSON.stringify(pf),
    );
  }
  {
    const r = await faultRun("hidden", { faults: ["hidden"] });
    ok("hidden tab: stops, no retry", r.starts === 1, `starts ${r.starts}`);
    ok("hidden tab: never offered", neverOffered(r));
    ok("hidden tab: says why", /this tab was hidden/.test(r.message), r.message);
  }
  {
    const r = await faultRun("undecodable", { faults: [], undecodable: true });
    ok("can't decode own clip, length right: offered once", r.starts === 1 && r.preview, JSON.stringify(r));
    ok("can't decode own clip: asks to check the sound", r.soundNote === "Please check the sound before you share.", r.soundNote);
  }
  {
    const r = await faultRun("clean", { faults: [] });
    ok("clean export: offered on the first try, no note", r.starts === 1 && r.preview && r.soundNote === "", JSON.stringify(r));
    ok("fault runs: no page errors", r.errs.length === 0, r.errs.join(" | "));
  }

  ok("no ElevenLabs or Fireworks API calls were made", apiCalls.length === 0, apiCalls.join(","));
  ok("no page errors", pageErrors.length === 0, pageErrors.join(" | "));
} catch (err) {
  failed++;
  console.error("  FAIL unexpected error:", err?.stack || err);
  if (serverLog) console.error("  server log tail:\n" + serverLog.slice(-1500));
} finally {
  try {
    await browser?.close();
  } catch {
    // ignore
  }
  try {
    browserProc?.kill();
  } catch {
    // ignore
  }
  try {
    // Kill the whole npm group: npm's SIGTERM does not reach next dev.
    process.kill(-server.pid, "SIGTERM");
  } catch {
    // already gone
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
console.log(`Sample clips: ${OUT}`);
if (failed > 0) exitCode = 1;
process.exit(exitCode);
