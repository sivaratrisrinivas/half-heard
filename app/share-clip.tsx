"use client";

// Ticket 09 — Share clip. A vertical 1080x1920 before-and-after clip made
// entirely in the browser from the same AudioBuffers the page already holds:
// the "before" is the app's own muffled level buffer, the "after" is the
// app's own new-sentence buffer. Canvas + Web Audio go straight into a
// MediaRecorder; nothing is uploaded, nothing is stored by us, no API calls.
//
// Three beats plus an end card: before (muffled audio, words blur in time
// using the app's own edge rule), the simpler sentence, after, then
// "Half Heard / half-heard.vercel.app" in the app's own design.

import { useEffect, useRef, useState, type RefObject } from "react";
import { M350_PAD } from "../lib/muffle.mjs";
import {
  CLIP_H,
  CLIP_W,
  beatAt,
  buildClipTimeline,
  trimWordsSpan,
} from "../lib/share-clip.mjs";

type ShareWord = { word: string; start: number; end: number };

type ShareClipProps = {
  // Refs to the app's own buffers, read only inside the click handler:
  // the "before" is the app's muffled level buffer for the first sentence,
  // the "after" is the app's new-sentence buffer.
  beforeBufferRef: RefObject<AudioBuffer | null>;
  beforeWords: ShareWord[];
  beforeLost: number[];
  afterBufferRef: RefObject<AudioBuffer | null>;
  afterWords: ShareWord[];
  afterLost: number[];
  suggestion: string;
  levelName: string;
  ensureCtx: () => AudioContext;
  // Show the opening button as the screen's main action.
  primary?: boolean;
};

// The app's own palette and blur amount (globals.css).
const PAPER = "#faf9f5";
const PAPER_INK = "#0d0d0d";
const PAPER_SOFT = "#565656";
const BOARD = "#1b3a2d";
const INK = "#f5f2e6";
const YELLOW = "#ffd84d";
const YELLOW_INK = "#15261d";
const FONT = '"Atkinson Hyperlegible", system-ui, sans-serif';
const SERIF = '"Newsreader", Georgia, serif';
// The green panel that holds the sentence, as on the page.
const PANEL = { x: 30, y: 380, w: CLIP_W - 60, h: 1160, r: 72 };
const BLUR_EM = 0.12; // matches --blur

const MP4_TYPES = [
  'video/mp4;codecs="avc1.42E01E,mp4a.40.2"',
  "video/mp4;codecs=avc1",
  "video/mp4",
];
const WEBM_TYPES = [
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
];

function pickMime(): { mime: string; format: "mp4" | "webm" } | null {
  const all = [
    ...MP4_TYPES.map((mime) => ({ mime, format: "mp4" as const })),
    ...WEBM_TYPES.map((mime) => ({ mime, format: "webm" as const })),
  ];
  for (const c of all) {
    try {
      if (MediaRecorder.isTypeSupported(c.mime)) return c;
    } catch {
      // keep trying
    }
  }
  return null;
}

// The Compare screen uses this to pick its main button.
export function canMakeClip(): boolean {
  return clipSupported() && pickMime() !== null;
}

function clipSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof MediaRecorder === "function" &&
    typeof HTMLCanvasElement === "function" &&
    typeof HTMLCanvasElement.prototype.captureStream === "function"
  );
}

type LaidWord = {
  text: string;
  x: number;
  y: number;
  width: number;
  lost: boolean;
  blurAt: number;
  speakStart: number;
  speakEnd: number;
};
type LaidBlock = { words: LaidWord[]; fontSize: number };

// Wrap a sentence into centered lines, shrinking the type until the whole
// sentence fits the clip comfortably. Word positions, blur times and
// speaking windows are precomputed once per beat.
function layoutSentence(
  ctx: CanvasRenderingContext2D,
  words: ShareWord[],
  lostIndices: number[],
  audioOffset: number,
): LaidBlock {
  const maxWidth = 940;
  const maxHeight = 1000;
  const lost = new Set(lostIndices);
  let chosen: { lines: { text: string; width: number }[][]; fontSize: number } | null =
    null;
  for (let fontSize = 104; fontSize >= 52; fontSize -= 4) {
    ctx.font = `700 ${fontSize}px ${FONT}`;
    const space = ctx.measureText(" ").width;
    const lines: { text: string; width: number }[][] = [];
    let line: { text: string; width: number }[] = [];
    let lineW = 0;
    let widest = 0;
    for (const w of words) {
      const width = ctx.measureText(w.word).width;
      const add = line.length === 0 ? width : space + width;
      if (line.length > 0 && lineW + add > maxWidth) {
        widest = Math.max(widest, lineW);
        lines.push(line);
        line = [{ text: w.word, width }];
        lineW = width;
      } else {
        line.push({ text: w.word, width });
        lineW += add;
      }
    }
    if (line.length > 0) {
      widest = Math.max(widest, lineW);
      lines.push(line);
    }
    const blockH = lines.length * fontSize * 1.32;
    if ((blockH <= maxHeight && widest <= maxWidth) || fontSize <= 52) {
      chosen = { lines, fontSize };
      if (blockH <= maxHeight && widest <= maxWidth) break;
    }
  }
  if (!chosen) return { words: [], fontSize: 52 };
  const { lines, fontSize } = chosen;
  ctx.font = `700 ${fontSize}px ${FONT}`;
  const space = ctx.measureText(" ").width;
  const lineHeight = fontSize * 1.32;
  const blockH = lines.length * lineHeight;
  const top = CLIP_H / 2 - blockH / 2 + lineHeight * 0.5;
  const out: LaidWord[] = [];
  lines.forEach((line, li) => {
    const lineW =
      line.reduce((s, item) => s + item.width, 0) + space * (line.length - 1);
    let x = CLIP_W / 2 - lineW / 2;
    const y = top + li * lineHeight + fontSize * 0.32;
    line.forEach((item) => {
      const w = words[out.length];
      if (!w) return;
      out.push({
        text: item.text,
        x,
        y,
        width: item.width,
        lost: lost.has(out.length),
        // The app's own edge rule: the word blurs the moment its sound is
        // muffled (Scribe start minus the 30 ms pad), beat-relative.
        blurAt: Math.max(0, w.start - M350_PAD - audioOffset),
        speakStart: Math.max(0, w.start - M350_PAD - audioOffset),
        speakEnd: w.end + M350_PAD - audioOffset,
      });
      x += item.width + space;
    });
  });
  return { words: out, fontSize };
}

// Plain wrapped text (the suggestion and the end card), centered lines.
function layoutText(
  ctx: CanvasRenderingContext2D,
  text: string,
  fontSpec: string,
  maxWidth = 940,
): { lines: string[]; lineHeight: number } {
  ctx.font = fontSpec;
  const fontSize = Number(/(\d+(?:\.\d+)?)px/.exec(fontSpec)?.[1] ?? 48);
  const lineHeight = fontSize * 1.32;
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (line && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = w;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return { lines, lineHeight };
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}

function drawEyebrow(
  ctx: CanvasRenderingContext2D,
  text: string,
  alpha: number,
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = PAPER_SOFT;
  ctx.font = `700 42px ${FONT}`;
  try {
    ctx.letterSpacing = "0.1em";
  } catch {
    // older browsers: plain spacing is fine
  }
  ctx.textAlign = "center";
  ctx.fillText(text, CLIP_W / 2, 310);
  try {
    ctx.letterSpacing = "0em";
  } catch {
    // ignore
  }
  ctx.restore();
}

type ClipBeat = {
  kind: "before" | "suggestion" | "after" | "end";
  start: number;
  duration: number;
  offset?: number;
};

type DrawData = {
  total: number;
  beats: ClipBeat[];
  before: LaidBlock;
  after: LaidBlock;
  suggestion: string;
  levelName: string;
};

function drawSentenceBeat(
  ctx: CanvasRenderingContext2D,
  block: LaidBlock,
  b: number, // beat-relative seconds
  eyebrow: string,
) {
  const fadeIn = Math.max(0, Math.min(1, b / 0.3));
  drawEyebrow(ctx, eyebrow, fadeIn);
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  for (const w of block.words) {
    const blurred = w.lost && b >= w.blurAt;
    const speaking = b >= w.speakStart && b < w.speakEnd;
    if (speaking) {
      ctx.fillStyle = YELLOW;
      roundRect(
        ctx,
        w.x - block.fontSize * 0.1,
        w.y - block.fontSize * 0.82,
        w.width + block.fontSize * 0.2,
        block.fontSize * 1.14,
        block.fontSize * 0.14,
      );
      ctx.fill();
    }
    if (w.lost) {
      // Dotted underline, like .word.lost on the page.
      ctx.save();
      ctx.strokeStyle = speaking ? YELLOW_INK : INK;
      ctx.lineWidth = Math.max(2, block.fontSize * 0.07);
      ctx.setLineDash([
        block.fontSize * 0.14,
        block.fontSize * 0.12,
      ]);
      ctx.beginPath();
      const uy = w.y + block.fontSize * 0.16;
      ctx.moveTo(w.x, uy);
      ctx.lineTo(w.x + w.width, uy);
      ctx.stroke();
      ctx.restore();
    }
    ctx.filter = blurred
      ? `blur(${(block.fontSize * BLUR_EM).toFixed(1)}px)`
      : "none";
    ctx.fillStyle = speaking ? YELLOW_INK : INK;
    ctx.font = `700 ${block.fontSize}px ${FONT}`;
    ctx.globalAlpha = fadeIn;
    ctx.fillText(w.text, w.x, w.y);
    ctx.filter = "none";
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

function drawFrame(ctx: CanvasRenderingContext2D, t: number, data: DrawData) {
  ctx.save();
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, CLIP_W, CLIP_H);
  const clamped = Math.max(0, Math.min(t, data.total));
  const beat = beatAt(data.beats, clamped) as ClipBeat;
  const b = clamped - beat.start;
  if (beat.kind !== "end") {
    ctx.fillStyle = BOARD;
    roundRect(ctx, PANEL.x, PANEL.y, PANEL.w, PANEL.h, PANEL.r);
    ctx.fill();
  }
  if (beat.kind === "before") {
    drawSentenceBeat(ctx, data.before, b, `BEFORE · ${data.levelName}`);
  } else if (beat.kind === "suggestion") {
    const fadeIn = Math.max(0, Math.min(1, b / 0.3));
    drawEyebrow(ctx, "TRY SAYING", fadeIn);
    ctx.save();
    ctx.fillStyle = INK;
    ctx.font = `700 96px ${FONT}`;
    ctx.textAlign = "center";
    const { lines, lineHeight } = layoutText(ctx, data.suggestion, `700 96px ${FONT}`);
    const top = CLIP_H / 2 - (lines.length * lineHeight) / 2 + lineHeight * 0.5;
    ctx.globalAlpha = fadeIn;
    lines.forEach((line, i) => ctx.fillText(line, CLIP_W / 2, top + i * lineHeight));
    ctx.restore();
  } else if (beat.kind === "after") {
    drawSentenceBeat(ctx, data.after, b, "NOW");
  } else {
    // End card: the logo, "Half" sharp and "Heard" blurred, and the link.
    const fadeIn = Math.max(0, Math.min(1, b / 0.35));
    ctx.save();
    ctx.globalAlpha = fadeIn;
    ctx.textBaseline = "alphabetic";
    const size = 150;
    ctx.font = `700 ${size}px ${FONT}`;
    const halfW = ctx.measureText("Half").width;
    const heardW = ctx.measureText("Heard").width;
    const space = ctx.measureText(" ").width;
    const x0 = CLIP_W / 2 - (halfW + space + heardW) / 2;
    ctx.fillStyle = PAPER_INK;
    ctx.fillText("Half", x0, CLIP_H / 2);
    ctx.filter = `blur(${(size * BLUR_EM).toFixed(1)}px)`;
    ctx.fillText("Heard", x0 + halfW + space, CLIP_H / 2);
    ctx.filter = "none";
    ctx.textAlign = "center";
    ctx.fillStyle = PAPER_INK;
    const line = layoutText(ctx, "Hear which words your students may miss.", `500 64px ${SERIF}`, 900);
    line.lines.forEach((l, i) => ctx.fillText(l, CLIP_W / 2, CLIP_H / 2 + 170 + i * line.lineHeight));
    ctx.fillStyle = PAPER_SOFT;
    ctx.font = `400 48px ${FONT}`;
    ctx.fillText("half-heard.vercel.app", CLIP_W / 2, CLIP_H / 2 + 200 + line.lines.length * line.lineHeight);
    ctx.restore();
  }
  ctx.restore();
}

type Ui = "button" | "panel" | "making" | "ready" | "error";

type ClipTimeline = { beats: ClipBeat[]; total: number };

// Why one recording attempt stopped without a usable clip.
type ClipFailure =
  | "hidden" // the tab was hidden: frames stop, so we stop and say why
  | "audio-stalled" // the sound clock stopped (suspended, interrupted, stalled)
  | "audio-drift" // the sound clock ran ahead of or behind real time
  | "clock-not-steady" // after a resume the sound clock never settled
  | "audio-locked" // sound never started
  | "no-mime"
  | "cancelled"
  | "failed";

class ClipError extends Error {
  reason: ClipFailure;
  constructor(reason: ClipFailure) {
    super(reason);
    this.reason = reason;
  }
}

export const CLIP_MESSAGES = {
  failedTwice: "The clip didn't come out right. Keep this tab open and try again.",
  hidden:
    "The clip stopped because this tab was hidden. Keep this tab open and on screen, then try again.",
  checkSound: "Please check the sound before you share.",
};

// The audio clock may stand still this long before the attempt is stopped.
const STALL_MS = 1000;
// The audio clock and real time may drift apart this much while recording.
// More than this and the file's length can't stay within 1 s of the plan
// (after a resume the clock can race ahead for a second or two while it warms
// up). Smaller drift is normal on a busy machine; the finished file is
// checked either way.
const MAX_DRIFT_S = 0.9;

// Wait until the audio clock keeps pace with real time over half a second,
// for up to 3 s. A freshly resumed clock can stand still or run fast first.
async function steadyClock(audio: AudioContext, ms = 3000): Promise<boolean> {
  const samples: { a: number; w: number }[] = [];
  const start = performance.now();
  while (performance.now() - start < ms) {
    samples.push({ a: audio.currentTime, w: performance.now() });
    const first = samples.find((x) => samples[samples.length - 1].w - x.w <= 500);
    const last = samples[samples.length - 1];
    if (first && last.w - samples[0].w >= 500) {
      const wall = (last.w - first.w) / 1000;
      const ratio = (last.a - first.a) / wall;
      if (wall >= 0.45 && ratio > 0.9 && ratio < 1.1 && audio.state === "running") return true;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
}
// Loudest 100 ms of each spoken part must reach this level (about -50 dBFS).
const MIN_PEAK_RMS = 0.003;

type RecordJob = {
  audio: AudioContext;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  data: DrawData;
  timeline: ClipTimeline;
  beforeBuffer: AudioBuffer;
  afterBuffer: AudioBuffer;
  picked: { mime: string; format: "mp4" | "webm" };
  onProgress: (t: number) => void;
};

type RecordRun = { promise: Promise<Blob>; abort: (reason: ClipFailure) => void };

// One recording attempt. Everything it starts (sources, tracks, timers,
// listeners) belongs to this run and is cleaned up only by this run, so a
// recorder that is still closing can never stop the next attempt's sound.
// A watchdog stops the attempt if the tab is hidden or the audio clock stops,
// instead of handing over a frozen or silent clip.
function recordClip(job: RecordJob): RecordRun {
  const { audio, canvas, ctx, data, timeline, beforeBuffer, afterBuffer, picked } = job;
  let failReason: ClipFailure | null = null;
  let settled = false;
  let resolveRun: (b: Blob) => void = () => {};
  let rejectRun: (e: ClipError) => void = () => {};
  const promise = new Promise<Blob>((res, rej) => {
    resolveRun = res;
    rejectRun = rej;
  });

  const sources: AudioBufferSourceNode[] = [];
  let raf: number | null = null;
  let watchdog: ReturnType<typeof setInterval> | null = null;
  let safety: ReturnType<typeof setTimeout> | null = null;
  const dest = audio.createMediaStreamDestination();
  const videoTracks = canvas.captureStream(30).getVideoTracks();
  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(
    new MediaStream([...videoTracks, ...dest.stream.getAudioTracks()]),
    { mimeType: picked.mime, videoBitsPerSecond: 5_000_000, audioBitsPerSecond: 128_000 },
  );

  const onVisibility = () => {
    if (document.hidden) abort("hidden");
  };

  function cleanup() {
    if (raf !== null) cancelAnimationFrame(raf);
    if (watchdog !== null) clearInterval(watchdog);
    if (safety !== null) clearTimeout(safety);
    raf = null;
    watchdog = null;
    safety = null;
    document.removeEventListener("visibilitychange", onVisibility);
    for (const src of sources) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    }
    sources.length = 0;
    videoTracks.forEach((tr) => tr.stop());
    try {
      dest.disconnect();
    } catch {
      // already disconnected
    }
  }

  function settle() {
    if (settled) return;
    settled = true;
    cleanup();
    if (failReason) rejectRun(new ClipError(failReason));
    else resolveRun(new Blob(chunks, { type: picked.mime }));
  }

  function stopRecorder() {
    if (recorder.state === "inactive") settle();
    else {
      try {
        recorder.stop(); // onstop settles
      } catch {
        settle();
      }
    }
  }

  function abort(reason: ClipFailure) {
    if (settled) return;
    failReason = failReason ?? reason;
    stopRecorder();
  }

  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  recorder.onstop = settle;
  recorder.onerror = () => abort("failed");

  try {
    // First frame before recording starts, so the video never opens blank.
    drawFrame(ctx, 0, data);
    recorder.start(500);
    const t0 = audio.currentTime + 0.25;
    for (const beat of timeline.beats) {
      if (beat.kind !== "before" && beat.kind !== "after") continue;
      const src = audio.createBufferSource();
      src.buffer = beat.kind === "before" ? beforeBuffer : afterBuffer;
      src.connect(dest);
      src.start(t0 + beat.start, beat.offset ?? 0, beat.duration);
      sources.push(src);
    }
    // A looping buffer of pure silence keeps the audio track producing
    // frames through the text beats and the end card, so the exported
    // file's audio stream runs to the very end.
    const keepAlive = audio.createBufferSource();
    keepAlive.buffer = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    keepAlive.loop = true;
    keepAlive.connect(dest);
    keepAlive.start(t0);
    keepAlive.stop(t0 + timeline.total + 0.1);
    sources.push(keepAlive);

    const tick = () => {
      if (settled) return;
      const t = audio.currentTime - t0;
      drawFrame(ctx, Math.max(0, Math.min(timeline.total, t)), data);
      job.onProgress(Math.max(0, Math.min(timeline.total, t)));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    // The watchdog runs on a timer, not on animation frames, so it still
    // runs when frames stop. It ends the clip on the audio clock.
    let lastClock = audio.currentTime;
    let lastMove = performance.now();
    const clock0 = audio.currentTime;
    const wall0 = performance.now();
    watchdog = setInterval(() => {
      if (settled) return;
      if (document.hidden) return abort("hidden");
      if (audio.state !== "running") return abort("audio-stalled");
      const now = performance.now();
      if (audio.currentTime > lastClock + 1e-4) {
        lastClock = audio.currentTime;
        lastMove = now;
      } else if (now - lastMove > STALL_MS) {
        return abort("audio-stalled");
      }
      const drift = audio.currentTime - clock0 - (now - wall0) / 1000;
      if (Math.abs(drift) > MAX_DRIFT_S) return abort("audio-drift");
      if (audio.currentTime - t0 >= timeline.total + 0.05) {
        drawFrame(ctx, timeline.total, data);
        stopRecorder();
      }
    }, 100);
    document.addEventListener("visibilitychange", onVisibility);
    // Last resort: the clock never reached the end in time.
    safety = setTimeout(() => abort("audio-stalled"), (timeline.total + 4) * 1000);
  } catch {
    abort("failed");
  }

  return { promise, abort };
}

// The sound used for one attempt: the page's own AudioContext on the first
// try; a fresh one for a retry, if this browser starts one without a tap
// (otherwise the page's own again). release() closes a fresh one.
async function clipAudio(
  attempt: number,
  ensureCtx: () => AudioContext,
): Promise<{ audio: AudioContext; release: () => void }> {
  const wake = async (c: AudioContext) => {
    if (c.state === "running") return;
    try {
      await Promise.race([c.resume(), new Promise((r) => setTimeout(r, 300))]);
    } catch {
      // checked by the caller
    }
  };
  if (attempt > 1) {
    let own: AudioContext | null = null;
    try {
      own = new AudioContext();
      await wake(own);
    } catch {
      own = null;
    }
    if (own && own.state === "running") {
      const fresh = own;
      return { audio: fresh, release: () => void fresh.close().catch(() => {}) };
    }
    void own?.close().catch(() => {});
  }
  const page = ensureCtx();
  await wake(page);
  return { audio: page, release: () => {} };
}

// Loudest 100 ms RMS of a mono signal between two times.
function peakRms(pcm: Float32Array, rate: number, from: number, to: number): number {
  const win = Math.max(1, Math.round(rate * 0.1));
  const a = Math.max(0, Math.floor(from * rate));
  const b = Math.min(pcm.length, Math.ceil(to * rate));
  let best = 0;
  for (let i = a; i + win <= b; i += Math.round(win / 2)) {
    let sum = 0;
    for (let j = i; j < i + win; j++) sum += pcm[j] * pcm[j];
    best = Math.max(best, Math.sqrt(sum / win));
  }
  return best;
}

// Does the file hold an audio track at all? (MP4: a "soun" handler;
// WebM: an Opus or Vorbis track.)
function hasAudioTrack(bytes: Uint8Array, format: "mp4" | "webm"): boolean {
  const needles = format === "mp4" ? ["soun"] : ["A_OPUS", "A_VORBIS"];
  const text = new TextDecoder("latin1").decode(bytes);
  return needles.some((n) => text.includes(n));
}

function waitFor(el: HTMLMediaElement, events: string[], ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (ok: boolean) => {
      clearTimeout(timer);
      events.forEach((e) => el.removeEventListener(e, onOk));
      el.removeEventListener("error", onErr);
      resolve(ok);
    };
    const onOk = () => done(true);
    const onErr = () => done(false);
    const timer = setTimeout(() => done(false), ms);
    events.forEach((e) => el.addEventListener(e, onOk, { once: true }));
    el.addEventListener("error", onErr, { once: true });
  });
}

type ClipCheck =
  | { ok: true; soundChecked: boolean }
  | { ok: false; why: string };

// Check the finished clip in the browser before anyone watches or shares it:
// its length is within 1 s of the plan, its picture is 1080x1920, and its
// sound decodes and is not silent during the before and after parts. If the
// browser can't decode its own audio but everything else is right, the clip
// is still offered, with a note to check the sound.
async function checkClip(blob: Blob, timeline: ClipTimeline, format: "mp4" | "webm"): Promise<ClipCheck> {
  const url = URL.createObjectURL(blob);
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "metadata";
  try {
    video.src = url;
    if (!(await waitFor(video, ["loadedmetadata"], 8000))) return { ok: false, why: "unreadable" };
    let duration = video.duration;
    if (!Number.isFinite(duration)) {
      // MediaRecorder files often leave the length out until the end is read.
      video.currentTime = 1e7;
      await waitFor(video, ["durationchange", "seeked"], 5000);
      duration = video.duration;
    }
    if (!Number.isFinite(duration) || Math.abs(duration - timeline.total) > 1) {
      return { ok: false, why: `length ${duration} vs ${timeline.total.toFixed(2)}` };
    }
    if (video.videoWidth !== CLIP_W || video.videoHeight !== CLIP_H) {
      return { ok: false, why: `size ${video.videoWidth}x${video.videoHeight}` };
    }
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }

  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (!hasAudioTrack(bytes, format)) return { ok: false, why: "no audio track" };
  let decoded: AudioBuffer;
  try {
    const rate = 44100;
    const offline = new OfflineAudioContext(1, rate, rate);
    decoded = await offline.decodeAudioData(bytes.buffer.slice(0) as ArrayBuffer);
  } catch {
    // The browser can't decode its own clip; the length and picture are right.
    return { ok: true, soundChecked: false };
  }
  const pcm = decoded.getChannelData(0);
  for (const beat of timeline.beats) {
    if (beat.kind !== "before" && beat.kind !== "after") continue;
    const level = peakRms(pcm, decoded.sampleRate, beat.start, beat.start + beat.duration);
    if (level < MIN_PEAK_RMS) return { ok: false, why: `${beat.kind} part silent (${level.toFixed(5)})` };
  }
  return { ok: true, soundChecked: true };
}

export default function ShareClip(props: ShareClipProps) {
  const {
    beforeBufferRef,
    beforeWords,
    beforeLost,
    afterBufferRef,
    afterWords,
    afterLost,
    suggestion,
    levelName,
    ensureCtx,
    primary = false,
  } = props;
  const [ui, setUi] = useState<Ui>("button");
  const [progress, setProgress] = useState(0);
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const [format, setFormat] = useState<"mp4" | "webm">("mp4");
  const [totalSec, setTotalSec] = useState(0);
  const [madeSec, setMadeSec] = useState(0);
  const [errMsg, setErrMsg] = useState("");
  const [canShare, setCanShare] = useState(false);
  const [attempt, setAttempt] = useState(1);
  const [checking, setChecking] = useState(false);
  const [soundNote, setSoundNote] = useState(false);
  // Why each attempt failed, kept on the element for tests and support
  // (no audio or text from the lesson, only the reason).
  const [attemptWhy, setAttemptWhy] = useState<string[]>([]);
  const [supported] = useState(clipSupported);

  const tokenRef = useRef(0);
  const runRef = useRef<RecordRun | null>(null);
  const blobRef = useRef<Blob | null>(null);
  const urlRef = useRef<string | null>(null);

  const ready =
    supported &&
    beforeWords.length > 0 &&
    afterWords.length > 0 &&
    !!suggestion;

  useEffect(() => {
    return () => {
      // Unmount or page change: stop any in-flight recording and discard it.
      // eslint-disable-next-line react-hooks/exhaustive-deps -- deliberate: invalidate any in-flight recording
      tokenRef.current++;
      runRef.current?.abort("cancelled");
      runRef.current = null;
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    };
  }, []);

  function fail(message: string) {
    setChecking(false);
    setUi("error");
    setErrMsg(message);
  }

  async function makeClip() {
    // Refs are read here, inside the click handler, never during render.
    const beforeBuffer = beforeBufferRef.current;
    const afterBuffer = afterBufferRef.current;
    if (!beforeBuffer || !afterBuffer) {
      fail("Play the lesson once first, then try the clip again.");
      return;
    }
    // An earlier attempt that is still closing finishes first.
    const previous = runRef.current;
    if (previous) {
      previous.abort("cancelled");
      await previous.promise.catch(() => {});
    }
    const token = ++tokenRef.current;
    const current = () => token === tokenRef.current;
    setUi("making");
    setErrMsg("");
    setProgress(0);
    setMadeSec(0);
    setAttempt(1);
    setChecking(false);
    setSoundNote(false);
    setAttemptWhy([]);
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
      setClipUrl(null);
    }
    blobRef.current = null;

    const beforeSpan = trimWordsSpan(beforeWords, beforeBuffer.duration);
    const afterSpan = trimWordsSpan(afterWords, afterBuffer.duration);
    const built = buildClipTimeline(beforeSpan, afterSpan);
    if (!built || built.tooLong) {
      fail(
        "These recordings together are longer than the 30-second clip. Say shorter instructions and try again, or screen-record instead.",
      );
      return;
    }
    const timeline = built as unknown as ClipTimeline;
    setTotalSec(timeline.total);

    try {
      // The page's own font, loaded before the first frame is drawn.
      try {
        await Promise.all([
          document.fonts.load(`700 96px ${FONT.replace(/"/g, "")}`),
          document.fonts.load(`400 48px ${FONT.replace(/"/g, "")}`),
          document.fonts.load(`500 64px ${SERIF.replace(/"/g, "")}`),
        ]);
      } catch {
        // system-ui fallback still draws
      }
      const canvas = document.createElement("canvas");
      canvas.width = CLIP_W;
      canvas.height = CLIP_H;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new ClipError("failed");
      const data: DrawData = {
        total: timeline.total,
        beats: timeline.beats,
        before: layoutSentence(ctx, beforeWords, beforeLost, timeline.beats[0].offset ?? 0),
        after: layoutSentence(ctx, afterWords, afterLost, timeline.beats[2].offset ?? 0),
        suggestion,
        levelName: levelName.toUpperCase(),
      };
      const picked = pickMime();
      if (!picked) throw new ClipError("no-mime");

      // Two tries: a clip that fails its check is made again once, by itself.
      for (let n = 1; n <= 2; n++) {
        if (!current()) return;
        setAttempt(n);
        setChecking(false);
        setProgress(0);
        setMadeSec(0);
        if (document.hidden) throw new ClipError("hidden");
        // The first try uses the page's own sound. A retry gets a fresh
        // AudioContext of its own (closed afterwards): after a stop or an
        // interruption the page's context can keep feeding the recorder badly
        // even once its clock runs again.
        const { audio, release } = await clipAudio(n, ensureCtx);
        try {
          if (audio.state !== "running") throw new ClipError("audio-locked");
          if (!(await steadyClock(audio))) {
            if (!current()) return;
            setAttemptWhy((w) => [...w, "clock-not-steady"]);
            continue;
          }
          if (!current()) return;

          const run = recordClip({
            audio,
            canvas,
            ctx,
            data,
            timeline,
            beforeBuffer,
            afterBuffer,
            picked,
            onProgress: (t) => {
              if (!current()) return;
              setProgress(t / timeline.total);
              setMadeSec(t);
            },
          });
          runRef.current = run;
          let blob: Blob;
          try {
            blob = await run.promise;
          } catch (err) {
            if (runRef.current === run) runRef.current = null;
            const reason = err instanceof ClipError ? err.reason : "failed";
            if (reason === "hidden" || reason === "cancelled") throw err;
            setAttemptWhy((w) => [...w, reason]);
            continue; // stalled or broken: make it again
          }
          if (runRef.current === run) runRef.current = null;
          if (!current()) return;

          setChecking(true);
          const check: ClipCheck =
            blob.size < 2000 ? { ok: false, why: "empty" } : await checkClip(blob, timeline, picked.format);
          if (!current()) return;
          setChecking(false);
          if (!check.ok) {
            setAttemptWhy((w) => [...w, check.why]);
            continue;
          }

          const url = URL.createObjectURL(blob);
          urlRef.current = url;
          blobRef.current = blob;
          setClipUrl(url);
          setFormat(picked.format);
          setSoundNote(!check.soundChecked);
          setCanShare(
            typeof navigator.share === "function" &&
              typeof navigator.canShare === "function" &&
              navigator.canShare({
                files: [
                  new File([blob], `half-heard-clip.${picked.format}`, {
                    type: picked.mime.split(";")[0],
                  }),
                ],
              }),
          );
          setUi("ready");
          return;
        } finally {
          release();
        }
      }
      if (current()) fail(CLIP_MESSAGES.failedTwice);
    } catch (err) {
      if (!current()) return;
      tokenRef.current++;
      runRef.current?.abort("cancelled");
      runRef.current = null;
      const reason = err instanceof ClipError ? err.reason : "failed";
      if (reason === "cancelled") return;
      fail(
        reason === "hidden"
          ? CLIP_MESSAGES.hidden
          : reason === "audio-locked"
            ? "Sound isn't available right now. Tap Play once on the page, then try the clip again."
            : reason === "no-mime"
              ? "This browser can't record video clips. You can still screen-record the page instead."
              : "The clip couldn't be made in this browser. Your lesson is still here — try again, or screen-record instead.",
      );
    }
  }

  function cancel() {
    tokenRef.current++;
    runRef.current?.abort("cancelled");
    runRef.current = null;
    setChecking(false);
    setUi("panel");
  }

  function closePanel() {
    // From the preview: keep the made clip until the next make or unmount
    // only if the teacher goes back to the result. Revoke when leaving.
    setUi("button");
  }

  if (!ready) return null;

  const clipName = `half-heard-clip.${format}`;

  if (ui === "button") {
    return (
      <button
        type="button"
        className={primary ? "primary" : "link-btn"}
        onClick={() => setUi("panel")}
      >
        Share clip
      </button>
    );
  }

  if (ui === "panel") {
    return (
      <div className="share-block" role="dialog" aria-label="Share clip">
        <p className="label">Share clip</p>
        <p className="small">
          A short vertical video: your sentence as a beginner may hear it, the
          simpler version, and the new one. It contains your voice.
        </p>
        <p className="small">
          It&rsquo;s made entirely in this browser — nothing is uploaded, and
          we never store it. You&rsquo;ll watch it before anything is shared.
        </p>
        <div className="controls">
          <button type="button" className="primary" onClick={() => void makeClip()}>
            Make the clip
          </button>
          <button type="button" className="link-btn" onClick={() => setUi("button")}>
            Not now
          </button>
        </div>
      </div>
    );
  }

  if (ui === "making") {
    return (
      <div className="share-block" role="status" data-clip-attempts={attemptWhy.join(" | ")}>
        <p className="working-text">
          {checking
            ? "Checking the clip…"
            : `${attempt > 1 ? "Making the clip again" : "Making the clip"}… ${madeSec.toFixed(1)}s of ${totalSec.toFixed(1)}s`}
        </p>
        <div className="meter" role="img" aria-label="Clip progress">
          <div
            className="meter-fill"
            style={{ transform: `scaleX(${Math.max(0.03, progress)})` }}
          />
        </div>
        <p className="small">Keep this tab open and on screen while it&rsquo;s made.</p>
        <div className="controls">
          <button type="button" className="link-btn" onClick={cancel}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  if (ui === "error") {
    return (
      <div className="share-block" data-clip-attempts={attemptWhy.join(" | ")}>
        <div className="message" role="alert">
          <p>{errMsg}</p>
          <p>
            <button
              type="button"
              className="link-btn"
              onClick={() => void makeClip()}
            >
              Try again
            </button>{" "}
            <button type="button" className="link-btn" onClick={() => setUi("button")}>
              Back to the lesson
            </button>
          </p>
        </div>
      </div>
    );
  }

  // ui === "ready": watch it first, then download or share.
  return (
    <div className="share-block" data-clip-attempts={attemptWhy.join(" | ")}>
      <p className="label">Watch it first</p>
      <video className="clip-preview" controls playsInline src={clipUrl ?? undefined} />
      {soundNote && <p className="small sound-note">{CLIP_MESSAGES.checkSound}</p>}
      {format === "webm" && (
        <p className="small">
          This browser can&rsquo;t make MP4s, so the clip is a WebM file. X
          may not accept WebM — sharing from a phone or Safari, or a screen
          recording, still works.
        </p>
      )}
      <div className="controls">
        <a className="primary" href={clipUrl ?? undefined} download={clipName}>
          Download
        </a>
        {canShare && (
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              const blob = blobRef.current;
              if (!blob || !clipUrl) return;
              const file = new File([blob], clipName, {
                type: blob.type.split(";")[0],
              });
              void navigator
                .share({
                  files: [file],
                  title: "Half Heard",
                  text: "What a beginner may hear — made with Half Heard",
                })
                .catch(() => {
                  // the teacher cancelled the share sheet; nothing to do
                });
            }}
          >
            Share
          </button>
        )}
        <button type="button" className="link-btn" onClick={() => void makeClip()}>
          Make it again
        </button>
        <button type="button" className="link-btn" onClick={closePanel}>
          Back
        </button>
      </div>
    </div>
  );
}
