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
  const [supported] = useState(clipSupported);

  const tokenRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const sourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const videoTracksRef = useRef<MediaStreamTrack[]>([]);
  const destRef = useRef<MediaStreamAudioDestinationNode | null>(null);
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
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (timerRef.current) clearTimeout(timerRef.current);
      try {
        recorderRef.current?.stop();
      } catch {
        // already stopped
      }
      for (const s of sourcesRef.current) {
        try {
          s.stop();
        } catch {
          // already stopped
        }
      }
      sourcesRef.current = [];
      videoTracksRef.current.forEach((t) => t.stop());
      videoTracksRef.current = [];
      try {
        destRef.current?.disconnect();
      } catch {
        // already disconnected
      }
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    };
  }, []);

  function cleanupRecording() {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    for (const s of sourcesRef.current) {
      try {
        s.stop();
      } catch {
        // already stopped
      }
    }
    sourcesRef.current = [];
    videoTracksRef.current.forEach((t) => t.stop());
    videoTracksRef.current = [];
    try {
      destRef.current?.disconnect();
    } catch {
      // already disconnected
    }
    destRef.current = null;
  }

  async function makeClip() {
    // Refs are read here, inside the click handler, never during render.
    const beforeBuffer = beforeBufferRef.current;
    const afterBuffer = afterBufferRef.current;
    if (!beforeBuffer || !afterBuffer) {
      setUi("error");
      setErrMsg("Play the lesson once first, then try the clip again.");
      return;
    }
    setUi("making");
    setErrMsg("");
    setProgress(0);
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
      setUi("error");
      setErrMsg(
        "These recordings together are longer than the 30-second clip. Say shorter instructions and try again, or screen-record instead.",
      );
      return;
    }
    const timeline = built as unknown as ClipTimeline;

    let recorder: MediaRecorder | null = null;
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
      if (!ctx) throw new Error("canvas");

      const data: DrawData = {
        total: timeline.total,
        beats: timeline.beats,
        before: layoutSentence(
          ctx,
          beforeWords,
          beforeLost,
          timeline.beats[0].offset ?? 0,
        ),
        after: layoutSentence(
          ctx,
          afterWords,
          afterLost,
          timeline.beats[2].offset ?? 0,
        ),
        suggestion,
        levelName: levelName.toUpperCase(),
      };

      const audio = ensureCtx();
      if (audio.state === "suspended") {
        try {
          await Promise.race([
            audio.resume(),
            new Promise((resolve) => setTimeout(resolve, 300)),
          ]);
        } catch {
          // fall through to the check below
        }
      }
      if (audio.state !== "running") {
        throw new Error("audio-locked");
      }

      const dest = audio.createMediaStreamDestination();
      destRef.current = dest;
      const videoStream = canvas.captureStream(30);
      videoTracksRef.current = videoStream.getVideoTracks();
      const stream = new MediaStream([
        ...videoTracksRef.current,
        ...dest.stream.getAudioTracks(),
      ]);
      const picked = pickMime();
      if (!picked) throw new Error("no-mime");
      const chunks: Blob[] = [];
      recorder = new MediaRecorder(stream, {
        mimeType: picked.mime,
        videoBitsPerSecond: 5_000_000,
        audioBitsPerSecond: 128_000,
      });
      recorderRef.current = recorder;
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      const token = ++tokenRef.current;
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        try {
          recorder?.stop();
        } catch {
          // already stopped
        }
      };
      recorder.onstop = () => {
        cleanupRecording();
        if (token !== tokenRef.current) return; // cancelled: discard quietly
        const blob = new Blob(chunks, { type: picked.mime });
        if (blob.size < 2000) {
          setUi("error");
          setErrMsg(
            "The clip came out empty. Please try again — nothing was shared.",
          );
          return;
        }
        const url = URL.createObjectURL(blob);
        urlRef.current = url;
        blobRef.current = blob;
        setClipUrl(url);
        setFormat(picked.format);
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
      };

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
        sourcesRef.current.push(src);
      }
      // A looping buffer of pure silence keeps the audio track producing
      // frames through the text beats and the end card, so the exported
      // file's audio stream runs to the very end instead of stopping after
      // the last spoken beat.
      const keepAlive = audio.createBufferSource();
      keepAlive.buffer = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
      keepAlive.loop = true;
      keepAlive.connect(dest);
      keepAlive.start(t0);
      keepAlive.stop(t0 + timeline.total + 0.1);
      sourcesRef.current.push(keepAlive);
      setTotalSec(timeline.total);
      setMadeSec(0);

      const tick = () => {
        if (token !== tokenRef.current) return;
        const t = audio.currentTime - t0;
        if (t >= timeline.total + 0.05) {
          finish();
          return;
        }
        drawFrame(ctx, Math.max(0, t), data);
        setProgress(Math.max(0, Math.min(1, t / timeline.total)));
        setMadeSec(Math.max(0, Math.min(timeline.total, t)));
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
      // Safety net: if the tab is hidden the animation loop pauses, but the
      // recorder still has to stop on time.
      timerRef.current = setTimeout(
        () => finish(),
        (timeline.total + 0.3) * 1000 + 250,
      );
    } catch (err) {
      tokenRef.current++;
      cleanupRecording();
      try {
        recorder?.stop();
      } catch {
        // already stopped
      }
      recorderRef.current = null;
      setUi("error");
      setErrMsg(
        err instanceof Error && err.message === "audio-locked"
          ? "Sound isn't available right now. Tap Play once on the page, then try the clip again."
          : err instanceof Error && err.message === "no-mime"
            ? "This browser can't record video clips. You can still screen-record the page instead."
            : "The clip couldn't be made in this browser. Your lesson is still here — try again, or screen-record instead.",
      );
    }
  }

  function cancel() {
    tokenRef.current++;
    cleanupRecording();
    const rec = recorderRef.current;
    if (rec) {
      rec.onstop = null;
      try {
        rec.stop();
      } catch {
        // already stopped
      }
    }
    recorderRef.current = null;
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
      <div className="share-block" role="status">
        <p className="working-text">
          Making the clip… {madeSec.toFixed(1)}s of {totalSec.toFixed(1)}s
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
      <div className="share-block">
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
    <div className="share-block">
      <p className="label">Watch it first</p>
      <video className="clip-preview" controls playsInline src={clipUrl ?? undefined} />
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
