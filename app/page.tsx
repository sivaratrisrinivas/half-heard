"use client";

import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { encodeWav } from "../lib/wav.mjs";
import { M350_CUTOFF, M350_Q_DB } from "../lib/biquad.mjs";
import { M350_PAD, applyMuffle, muffleWindows } from "../lib/muffle.mjs";
import {
  isKnownWord,
  knownWordForms,
  lostWordsAtLevel,
} from "../lib/word-levels.mjs";
import {
  addKnownWord,
  readKnownWords,
  removeKnownWord,
} from "../lib/known-words.mjs";
import { TEST_SENTENCES } from "../lib/test-sentences";
import { FIXTURE_AUDIO_URL, FIXTURE_WORDS } from "../lib/local-fixture";
import {
  SAVED_EXAMPLES,
  SAVED_EXAMPLE_ORDER,
  type SavedExampleId,
} from "../lib/saved-examples";
import {
  canStartBeforeSession,
  countBeforeSuccess,
  readLiveSessions,
  resetLiveSessions,
} from "../lib/sessions.mjs";
import ShareClip, { canMakeClip } from "./share-clip";
import { dropLine } from "../lib/drop-line.mjs";

const MAX_SECONDS = 15;
const MIN_SECONDS = 0.8;

type Word = { word: string; start: number; end: number; name?: boolean };
type Step = "ready" | "recording" | "working" | "result";
// 1 = Beginner (A1), 2 = Elementary (A2), 3 = Intermediate (B1).
type LevelKey = 1 | 2 | 3;

type FixHint = { word: string; hint: string };
type FixLost = { word: string; level: number | null; levelName: string | null };
type FixOption = {
  suggestion: string;
  hints: FixHint[];
  lost: FixLost[];
  unhintedLost: string[];
};
type FixResult = FixOption & {
  alternatives?: FixOption[];
  clear?: boolean;
  fallback?: boolean;
  message?: string | null;
};

const normFixWord = (s: string) => s.toLowerCase().replace(/[^a-z']/g, "");

const cleanWord = (s: string) => s.replace(/[^A-Za-z']/g, "");

// Match the closing words to what the hint asks the teacher to do.
function hintAction(hints: FixHint[], count: number) {
  const pronoun = count === 1 ? "it" : "them";
  const texts = hints.map((h) => h.hint.toLowerCase());
  if (texts.length > 0 && texts.every((t) => /\bpoint\b/.test(t))) {
    return `you're pointing to ${pronoun}`;
  }
  if (texts.length > 0 && texts.every((t) => /\bhold up\b/.test(t))) {
    return `you're holding ${pronoun} up`;
  }
  return `you're showing ${pronoun}`;
}

// One plain line that says the result once.
function compareLine(
  before: number,
  now: number,
  lost: string[],
  showing: boolean,
  hints: FixHint[],
) {
  if (now === 0) return "Nothing is left. It's clear!";
  if (now >= before) {
    return `Still ${now} ${now === 1 ? "word" : "words"} lost — try saying the simpler version again.`;
  }
  const names = lost.map((w) => `'${cleanWord(w)}'`);
  const list =
    names.length === 1
      ? names[0]
      : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  const tail = showing ? `, and ${hintAction(hints, now)}.` : ".";
  return `Only ${list} ${now === 1 ? "is" : "are"} left${tail}`;
}

const NO_SIMPLER = "We couldn't find a simpler sentence right now. Try again, or write your own.";

const capFirst = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

function missingLine(level: LevelKey, lost: number) {
  const who =
    level === 1
      ? "A beginner"
      : level === 2
        ? "An elementary learner"
        : "An intermediate learner";
  return `${who} may miss ${lost} ${lost === 1 ? "word" : "words"}.`;
}

// The home screen's sample: the checked demo sentence, with the four words
// the word list marks lost at Beginner (BRIEF.md test cases).
const SAMPLE_WORDS = "Could you grab the scissors from the drawer and cut along the dotted line?".split(" ");
const SAMPLE_LOST = new Set([2, 4, 7, 12]);

const LEVEL_BUTTONS: { key: LevelKey; label: string }[] = [
  { key: 1, label: "Beginner" },
  { key: 2, label: "Elementary" },
  { key: 3, label: "Intermediate" },
];

const levelLabel = (lvl: LevelKey) => LEVEL_BUTTONS[lvl - 1].label;

// Playback race guard, module scope so it also invalidates any playback
// left over from a previous mount of the page. Every play or stop bumps
// this token; scheduled work (rAF loop, onended handlers) from an older
// playback stops itself when it sees a newer token, so old sound or a
// second sound can never continue after a quick switch, a double play, a
// word correction or a new recording.
let playToken = 0;

// The English word list (SCOWL, ~37k words) is loaded on demand as its
// own chunk when a recording starts, so it never slows the first paint.
let englishWordsPromise: Promise<Set<string>> | null = null;
function loadEnglishWords() {
  if (!englishWordsPromise) {
    englishWordsPromise = import("../lib/english-words.mjs").then(
      (m: { ENGLISH_WORDS: string }) => new Set(m.ENGLISH_WORDS.split(" ")),
    );
  }
  return englishWordsPromise;
}

const MIC_BLOCKED =
  "The microphone is blocked. Allow microphone access for this site in your browser settings, then try again.";
const NO_SPEECH =
  "We didn't hear any speech. Move a little closer to the microphone and try again.";
const TOO_SHORT =
  "That recording was too short. Say one full instruction, then tap Stop.";
const TOO_LONG =
  "That recording was too long. Keep it to one instruction (15 seconds max).";
const NO_INTERNET =
  "No internet connection. Your recording is still here — check your connection and try again.";
const SLOW_CONNECTION =
  "The connection is slow or dropped. Your recording is still here — check your internet and try again.";
const SERVICE_FAILED =
  "The speech-to-text service isn't responding right now. Your recording is still here — please try again in a moment.";
const UNREADABLE =
  "We couldn't read that recording. Please record again.";
const TRANSCRIBE_TIMEOUT_MS = 25000;
const SLOW_NOTE_AFTER_MS = 8000;
const FIX_SLOW_AFTER_MS = 5000;

// iPhone Safari: the audio session type decides whether sound plays through
// the silent switch and whether it comes out of the speaker or the earpiece
// after the microphone has been used. Safari 16.4+ exposes audioSession;
// older iOS ignores this and still needs a real device check.
function setAudioSession(type: "playback" | "play-and-record" | "auto") {
  if (typeof navigator === "undefined") return;
  const session = (navigator as Navigator & { audioSession?: { type?: string } })
    .audioSession;
  if (!session) return;
  try {
    session.type = type;
  } catch {
    // older iOS: no audioSession support
  }
}

function isAbortError(err: unknown) {
  return (
    typeof err === "object" &&
    err !== null &&
    "name" in err &&
    (err as { name?: string }).name === "AbortError"
  );
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  ms: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function friendlyMicError(err: unknown) {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
    return MIC_BLOCKED;
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No microphone was found. Check that one is connected and allowed, then try again.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "The microphone is busy in another app. Close it and try again.";
  }
  return "Could not open the microphone. Check your browser settings and try again.";
}

function pickMimeType() {
  if (typeof MediaRecorder === "undefined") return "";
  // Android Chrome records WebM/Opus; iPhone Safari records MP4/AAC.
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/mp4;codecs=mp4a.40.2",
    "audio/ogg;codecs=opus",
  ];
  for (const type of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(type)) return type;
    } catch {
      // ignore and try the next type
    }
  }
  return "";
}

function decodeAudio(ctx: AudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    const maybePromise = ctx.decodeAudioData(data, resolve, reject);
    if (maybePromise && typeof maybePromise.then === "function") {
      maybePromise.then(resolve, reject);
    }
  });
}

export default function Home() {
  const isLocal = useSyncExternalStore(
    () => () => {},
    () => {
      const host = window.location.hostname;
      return host === "localhost" || host === "127.0.0.1" || host === "::1";
    },
    () => false,
  );
  const [testId, setTestId] = useState(TEST_SENTENCES[0].id);
  const fixture = useSyncExternalStore(
    (onChange) => {
      window.addEventListener("hh-fixture-change", onChange);
      return () => window.removeEventListener("hh-fixture-change", onChange);
    },
    () => localStorage.getItem("hh-fixture") === "1",
    () => false,
  );
  const [step, setStep] = useState<Step>("ready");
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [words, setWords] = useState<Word[]>([]);
  const [level, setLevel] = useState<LevelKey>(1);
  const [lostIndices, setLostIndices] = useState<number[]>([]);
  const [returnedIndices, setReturnedIndices] = useState<number[]>([]);
  const [allClear, setAllClear] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [playTime, setPlayTime] = useState(0);
  const [editing, setEditing] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const [fixState, setFixState] = useState<"idle" | "loading" | "done" | "own">("idle");
  const [fixResult, setFixResult] = useState<FixResult | null>(null);
  const [fixOptionIndex, setFixOptionIndex] = useState(0);
  const [ownText, setOwnText] = useState("");
  const [ownLost, setOwnLost] = useState<string[]>([]);
  const [sessionBlocked, setSessionBlocked] = useState(false);
  const [sessionsUsed, setSessionsUsed] = useState(() =>
    typeof window === "undefined" ? 0 : readLiveSessions(window.localStorage),
  );
  const [fixedStep, setFixedStep] = useState<"idle" | "recording" | "working" | "result">("idle");
  const [fixedElapsed, setFixedElapsed] = useState(0);
  const [fixedWords, setFixedWords] = useState<Word[]>([]);
  const [fixedLostIndices, setFixedLostIndices] = useState<number[]>([]);
  const [fixedError, setFixedError] = useState("");
  const [fixedNote, setFixedNote] = useState("");
  const [playingKind, setPlayingKind] = useState<"main" | "fixed" | null>(null);
  const [savedId, setSavedId] = useState<SavedExampleId | null>(null);
  const [exampleLoading, setExampleLoading] = useState(false);
  const [compareSharp, setCompareSharp] = useState(false);
  const [micQuiet, setMicQuiet] = useState(false);
  const [knownWords, setKnownWords] = useState<string[]>(() =>
    typeof window === "undefined" ? [] : readKnownWords(window.localStorage),
  );
  const [canRetryBefore, setCanRetryBefore] = useState(false);
  const [beforeSlow, setBeforeSlow] = useState(false);
  const [fixSlow, setFixSlow] = useState(false);
  const [fixMessage, setFixMessage] = useState("");
  const [fixedCanRetry, setFixedCanRetry] = useState(false);
  const [fixedSlow, setFixedSlow] = useState(false);
  // The browser blocked autoplay: show one Play button instead.
  const [needsTap, setNeedsTap] = useState(false);
  const [levelsOpen, setLevelsOpen] = useState(false);
  // The server's per-visitor or daily limit was reached (saved examples
  // still work): the error screen's main button offers an example.
  const [limitHit, setLimitHit] = useState(false);

  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const originalRef = useRef<AudioBuffer | null>(null);
  const levelBufferRef = useRef<AudioBuffer | null>(null);
  const monoRef = useRef<Float32Array<ArrayBuffer> | null>(null);
  const filteredRef = useRef<Float32Array | null>(null);
  const sampleRateRef = useRef<number>(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const mimeRef = useRef("");
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const limitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stoppedAtLimitRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const englishRef = useRef<Set<string> | null>(null);
  const fixTokenRef = useRef(0);
  const fixedTokenRef = useRef(0);
  const fixedRecorderRef = useRef<MediaRecorder | null>(null);
  const fixedMimeRef = useRef("");
  const fixedStreamRef = useRef<MediaStream | null>(null);
  const fixedChunksRef = useRef<Blob[]>([]);
  const fixedLimitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fixedTickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fixedStoppedAtLimitRef = useRef(false);
  const fixedMonoRef = useRef<Float32Array<ArrayBuffer> | null>(null);
  const fixedFilteredRef = useRef<Float32Array | null>(null);
  const fixedOriginalRef = useRef<AudioBuffer | null>(null);
  const fixedLevelBufferRef = useRef<AudioBuffer | null>(null);
  const fixedSampleRateRef = useRef(0);
  const exampleTokenRef = useRef(0);
  const levelBarRef = useRef<HTMLDivElement | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const meterSrcRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const quietSinceRef = useRef<number | null>(null);
  const journeyCountedRef = useRef(false);

  const selected = TEST_SENTENCES.find((t) => t.id === testId) ?? TEST_SENTENCES[0];
  // Saved examples always start in their original state, so known words
  // from live sessions are never applied to them.
  const activeKnownForms = savedId ? null : knownWordForms(knownWords);

  useEffect(() => {
    return () => {
      if (limitTimerRef.current) clearTimeout(limitTimerRef.current);
      if (tickRef.current) clearInterval(tickRef.current);
      if (fixedLimitTimerRef.current) clearTimeout(fixedLimitTimerRef.current);
      if (fixedTickRef.current) clearInterval(fixedTickRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (meterRafRef.current) cancelAnimationFrame(meterRafRef.current);
      try {
        meterSrcRef.current?.disconnect();
      } catch {
        // already disconnected
      }
      playToken++;
      try {
        sourceRef.current?.stop();
      } catch {
        // playback already ended
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      fixedStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Sound only starts after a tap: create/resume the AudioContext inside a
  // tap handler (and again before playback where the browser allows it).
  function ensureCtx() {
    if (!ctxRef.current) ctxRef.current = new AudioContext();
    if (ctxRef.current.state === "suspended") {
      void ctxRef.current.resume().catch(() => {});
    }
    return ctxRef.current;
  }

  function stopPlayback() {
    playToken++;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    try {
      sourceRef.current?.stop();
    } catch {
      // playback already ended
    }
    sourceRef.current = null;
    setPlaying(false);
    setPlayingKind(null);
    setPlayTime(0);
  }

  async function playFromStart(
    buffer: AudioBuffer | null,
    kind: "main" | "fixed" = "main",
    onEnded?: () => void,
  ) {
    if (!buffer) return;
    stopPlayback();
    // Playback session: speaker at media volume, and through the silent
    // switch where Safari supports it.
    setAudioSession("playback");
    const ctx = ensureCtx();
    const token = ++playToken;
    if (ctx.state !== "running") {
      try {
        // iPhone Safari can leave resume() pending until the next tap.
        // Wait a moment, then leave the Play button as the next step.
        await Promise.race([
          ctx.resume(),
          new Promise((resolve) => setTimeout(resolve, 400)),
        ]);
      } catch {
        // the Play button is the fallback if the browser still blocks sound
      }
    }
    // A newer play or stop may have happened while the context resumed.
    if (playToken !== token) return;
    if (ctx.state !== "running") {
      setNeedsTap(true);
      return;
    }
    setNeedsTap(false);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    sourceRef.current = src;
    const duration = buffer.duration;
    src.onended = () => {
      if (playToken !== token) return;
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      setPlaying(false);
      setPlayingKind(null);
      setPlayTime(0);
      onEnded?.();
    };
    const startedAt = ctx.currentTime;
    src.start();
    setPlaying(true);
    setPlayingKind(kind);
    setPlayTime(0);
    const tick = () => {
      if (playToken !== token) return;
      const t = ctx.currentTime - startedAt;
      if (t >= duration) {
        setPlaying(false);
        setPlayingKind(null);
        return; // onended does the final cleanup
      }
      setPlayTime(t);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }

  // The ending: play the first sentence (at the chosen level), then the new
  // sentence, back to back. The blurred words sharpen as the new one plays.
  async function playBoth() {
    if (!levelBufferRef.current || !fixedLevelBufferRef.current) return;
    setCompareSharp(false);
    await playFromStart(levelBufferRef.current, "main", () => {
      setCompareSharp(true);
      void playFromStart(fixedLevelBufferRef.current, "fixed");
    });
  }

  function stopMeter() {
    if (meterRafRef.current) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    try {
      meterSrcRef.current?.disconnect();
    } catch {
      // already disconnected
    }
    meterSrcRef.current = null;
    quietSinceRef.current = null;
    setMicQuiet(false);
  }

  // Simple live sound level while recording, so the teacher can see the
  // microphone is working. Very quiet for 1.5 s shows a closer-mic hint.
  function startMeter(stream: MediaStream) {
    stopMeter();
    const ctx = ensureCtx();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    src.connect(analyser);
    meterSrcRef.current = src;
    const data = new Uint8Array(analyser.fftSize);
    const loop = () => {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        const v = (data[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / data.length);
      const db = 20 * Math.log10(rms + 1e-7);
      const level = Math.max(0, Math.min(1, (db + 50) / 40));
      const bar = levelBarRef.current;
      if (bar) bar.style.setProperty("--lvl", Math.max(0.04, level).toFixed(3));
      const now = performance.now();
      if (rms < 0.008) {
        if (quietSinceRef.current === null) quietSinceRef.current = now;
        if (now - quietSinceRef.current > 1500) setMicQuiet(true);
      } else {
        quietSinceRef.current = null;
        setMicQuiet((q) => (q ? false : q));
      }
      meterRafRef.current = requestAnimationFrame(loop);
    };
    meterRafRef.current = requestAnimationFrame(loop);
  }

  async function fetchDecode(ctx: AudioContext, url: string) {
    const res = await fetch(url);
    if (!res.ok) throw new Error("audio unavailable");
    return decodeAudio(ctx, await res.arrayBuffer());
  }

  // Saved example: the whole journey (hear it, fix it, compare) from
  // pre-recorded, pre-muffled audio. No microphone, no API calls.
  async function openSavedExample(id: SavedExampleId) {
    stopPlayback();
    stopMeter();
    resetResult();
    const token = ++exampleTokenRef.current;
    setSavedId(id);
    setError("");
    setNote("");
    setExampleLoading(true);
    const ex = SAVED_EXAMPLES[id];
    try {
      const ctx = ensureCtx();
      setAudioSession("playback");
      const [origBuf, begBuf, afterBuf] = await Promise.all([
        fetchDecode(ctx, ex.before.originalUrl),
        fetchDecode(ctx, ex.before.beginnerUrl),
        fetchDecode(ctx, ex.after.beginnerUrl),
      ]);
      if (token !== exampleTokenRef.current) return;
      const en = await loadEnglishWords().catch(() => null);
      if (token !== exampleTokenRef.current) return;
      englishRef.current = en;
      originalRef.current = origBuf;
      levelBufferRef.current = begBuf;
      fixedOriginalRef.current = afterBuf;
      fixedLevelBufferRef.current = afterBuf;
      const beforeWords = ex.before.words;
      const afterWords = ex.after.words;
      const beforeReport = lostWordsAtLevel(beforeWords, 1, en);
      const afterReport = lostWordsAtLevel(afterWords, 1, en);
      setWords(beforeWords);
      setLevel(1);
      setLostIndices(beforeReport.indices);
      setReturnedIndices([]);
      setAllClear(beforeReport.lost.length === 0);
      setFixedWords(afterWords);
      setFixedLostIndices(afterReport.indices);
      setFixResult({
        suggestion: ex.after.suggestion,
        hints: ex.after.hints,
        lost: afterReport.lost.map((l: { word: string; level: number | null }) => ({
          word: l.word,
          level: l.level,
          levelName: null,
        })),
        unhintedLost: [],
      });
      setFixOptionIndex(0);
      setFixState("idle");
      setOwnText("");
      setOwnLost([]);
      setSessionBlocked(false);
      journeyCountedRef.current = false;
      setFixedStep("idle");
      setFixedError("");
      setFixedNote("");
      setEditing(null);
      setEditText("");
      setExampleLoading(false);
      setStep("result");
      await playFromStart(levelBufferRef.current, "main");
    } catch {
      if (token !== exampleTokenRef.current) return;
      setExampleLoading(false);
      setSavedId(null);
      setStep("ready");
      setError("The saved example could not load. Please try again.");
    }
  }

  function nextSavedExample(): SavedExampleId {
    if (!savedId) return "stomach";
    const i = SAVED_EXAMPLE_ORDER.indexOf(savedId);
    return SAVED_EXAMPLE_ORDER[(i + 1) % SAVED_EXAMPLE_ORDER.length];
  }

  function clearTimers() {
    if (limitTimerRef.current) {
      clearTimeout(limitTimerRef.current);
      limitTimerRef.current = null;
    }
    if (tickRef.current) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
  }

  function stopFixedTimers() {
    if (fixedLimitTimerRef.current) {
      clearTimeout(fixedLimitTimerRef.current);
      fixedLimitTimerRef.current = null;
    }
    if (fixedTickRef.current) {
      clearInterval(fixedTickRef.current);
      fixedTickRef.current = null;
    }
  }

  // Clear the fixed-sentence recording and its audio (called when the
  // suggestion is cleared or replaced).
  function clearFixedRecording() {
    fixedTokenRef.current++;
    setCompareSharp(false);
    stopFixedTimers();
    const rec = fixedRecorderRef.current;
    if (rec) {
      rec.onstop = null;
      if (rec.state !== "inactive") {
        try {
          rec.stop();
        } catch {
          // already stopped
        }
      }
    }
    fixedRecorderRef.current = null;
    fixedStreamRef.current?.getTracks().forEach((t) => t.stop());
    fixedStreamRef.current = null;
    fixedChunksRef.current = [];
    fixedMonoRef.current = null;
    fixedFilteredRef.current = null;
    fixedOriginalRef.current = null;
    fixedLevelBufferRef.current = null;
    fixedSampleRateRef.current = 0;
    setFixedStep("idle");
    setFixedElapsed(0);
    setFixedWords([]);
    setFixedLostIndices([]);
    setFixedError("");
    setFixedNote("");
    setFixedCanRetry(false);
    setFixedSlow(false);
  }

  // Changing level, fixing a word or recording again clears the old
  // suggestion (and any recording of the new sentence). In a saved
  // example, Back keeps the saved new-version audio for Compare.
  function clearFix(force = false) {
    fixTokenRef.current++;
    stopPlayback();
    setFixState("idle");
    setOwnText("");
    setOwnLost([]);
    if (savedId && !force) return;
    setFixResult(null);
    setFixOptionIndex(0);
    clearFixedRecording();
  }

  function resetResult() {
    exampleTokenRef.current++;
    setSavedId(null);
    clearFix(true);
    setExampleLoading(false);
    setWords([]);
    setLevel(1);
    setLostIndices([]);
    setReturnedIndices([]);
    setAllClear(false);
    setEditing(null);
    setEditText("");
    originalRef.current = null;
    levelBufferRef.current = null;
    monoRef.current = null;
    filteredRef.current = null;
    sampleRateRef.current = 0;
    englishRef.current = null;
    setCanRetryBefore(false);
    setBeforeSlow(false);
    setFixedCanRetry(false);
    setFixedSlow(false);
    setFixSlow(false);
    setFixMessage("");
  }

  // Back to the first screen (the header's Start again link).
  function goHome() {
    stopPlayback();
    stopMeter();
    clearTimers();
    const rec = recorderRef.current;
    if (rec) {
      rec.onstop = null;
      if (rec.state !== "inactive") {
        try {
          rec.stop();
        } catch {
          // already stopped
        }
      }
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    resetResult();
    setError("");
    setNote("");
    setNeedsTap(false);
    setLevelsOpen(false);
    setLimitHit(false);
    setSessionBlocked(false);
    setStep("ready");
  }

  async function startRecording() {
    setError("");
    setNote("");
    setLimitHit(false);
    stopMeter();
    const used = readLiveSessions(window.localStorage);
    setSessionsUsed(used);
    if (
      !canStartBeforeSession({
        isLocal,
        journeyCounted: journeyCountedRef.current,
        used,
      })
    ) {
      resetResult();
      setStep("ready");
      setSessionBlocked(true);
      return;
    }
    setSessionBlocked(false);
    // Create and unlock the AudioContext in this tap before any await, so
    // iPhone Safari allows the result to play afterwards.
    ensureCtx();
    // Start fetching the English word list now, while the teacher speaks,
    // so the sentence-start name check is ready when the result appears.
    void loadEnglishWords().catch(() => {});
    if (isLocal && fixture) {
      resetResult();
      setStep("working");
      await runFixture();
      return;
    }
    const prevStep: Step = step === "recording" ? "ready" : step;
    setAudioSession("play-and-record");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { autoGainControl: true, channelCount: 1 },
      });
      // The microphone opened: only now clear the previous result. If the
      // microphone is blocked, the teacher keeps what they already had.
      resetResult();
      streamRef.current = stream;
      startMeter(stream);
      const mimeType = pickMimeType();
      mimeRef.current = mimeType;
      let recorder: MediaRecorder;
      try {
        recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);
      } catch {
        recorder = new MediaRecorder(stream);
      }
      recorderRef.current = recorder;
      chunksRef.current = [];
      stoppedAtLimitRef.current = false;
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => void finishRecording();
      recorder.start();
      setElapsed(0);
      setStep("recording");
      tickRef.current = setInterval(() => {
        setElapsed((e) => Math.min(MAX_SECONDS, Math.round((e + 0.1) * 10) / 10));
      }, 100);
      limitTimerRef.current = setTimeout(() => {
        stoppedAtLimitRef.current = true;
        const rec = recorderRef.current;
        if (rec && rec.state !== "inactive") rec.stop();
      }, MAX_SECONDS * 1000);
    } catch (err) {
      stopMeter();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setStep(prevStep);
      setError(friendlyMicError(err));
    }
  }

  function stopRecording() {
    clearTimers();
    stopMeter();
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }

  // Compute the chosen level's playback buffer from the cached recording
  // and 350 Hz-filtered copy, all in the browser: no ElevenLabs call. If
  // nothing is lost at the level, the buffer is the original untouched.
  function renderLevel(
    nextWords: Word[],
    lvl: LevelKey,
    knownList: string[] = knownWords,
  ) {
    const mono = monoRef.current;
    const filtered = filteredRef.current;
    const sampleRate = sampleRateRef.current;
    const ctx = ctxRef.current;
    if (!mono || !filtered || !sampleRate || !ctx || !originalRef.current) return;
    const knownForms = savedId ? null : knownWordForms(knownList);
    const report = lostWordsAtLevel(nextWords, lvl, englishRef.current, knownForms);
    setLostIndices(report.indices);
    if (report.lost.length === 0) {
      levelBufferRef.current = originalRef.current;
      setAllClear(true);
      return;
    }
    const windows = muffleWindows(nextWords, report.indices, mono.length / sampleRate);
    const out = applyMuffle(mono, filtered, windows, sampleRate);
    const buffer = ctx.createBuffer(1, out.length, sampleRate);
    buffer.copyToChannel(out, 0);
    levelBufferRef.current = buffer;
    setAllClear(false);
  }

  function selectLevel(next: LevelKey) {
    if (savedId || step !== "result" || next === level || words.length === 0) return;
    const prevLost = lostIndices;
    const newLost = lostWordsAtLevel(words, next, englishRef.current, activeKnownForms).indices;
    clearFix();
    setLevel(next);
    // Words lost at the previous level but not at this one came back.
    setReturnedIndices(prevLost.filter((i) => !newLost.includes(i)));
    renderLevel(words, next);
    void playFromStart(levelBufferRef.current);
  }

  async function runFixture() {
    try {
      const ctx = ensureCtx();
      const res = await fetch(FIXTURE_AUDIO_URL);
      if (!res.ok) throw new Error("fixture audio unavailable");
      const decoded = await decodeAudio(ctx, await res.arrayBuffer());
      await processDecoded(decoded, true);
    } catch {
      setError(UNREADABLE);
      setStep("ready");
    }
  }

  async function finishRecording() {
    clearTimers();
    stopMeter();
    setStep("working");
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setNote(
      stoppedAtLimitRef.current ? "Keep it to one instruction (15 seconds max)." : "",
    );
    try {
      const ctx = ensureCtx();
      const blob = new Blob(chunksRef.current, {
        type: recorderRef.current?.mimeType || mimeRef.current || "audio/webm",
      });
      if (blob.size === 0) {
        setError(TOO_SHORT);
        setStep("ready");
        return;
      }
      let decoded: AudioBuffer;
      try {
        decoded = await decodeAudio(ctx, await blob.arrayBuffer());
      } catch {
        setError(UNREADABLE);
        setStep("ready");
        return;
      }
      await processDecoded(decoded, false);
    } catch {
      setError(UNREADABLE);
      setStep("ready");
    }
  }

  async function processDecoded(decoded: AudioBuffer, isFixture: boolean) {
    const ctx = ensureCtx();
    const maxSamples = Math.floor(MAX_SECONDS * decoded.sampleRate);
    const length = Math.min(decoded.length, maxSamples);
    const mono = new Float32Array(length);
    for (let c = 0; c < decoded.numberOfChannels; c++) {
      const data = decoded.getChannelData(c);
      for (let i = 0; i < length; i++) mono[i] += data[i] / decoded.numberOfChannels;
    }
    const sampleRate = decoded.sampleRate;
    if (mono.length / sampleRate < MIN_SECONDS) {
      setError(TOO_SHORT);
      setCanRetryBefore(false);
      setStep("ready");
      return;
    }
    const original = ctx.createBuffer(1, mono.length, sampleRate);
    original.copyToChannel(mono, 0);
    originalRef.current = original;
    monoRef.current = mono;
    sampleRateRef.current = sampleRate;
    await transcribeAndShow(mono, sampleRate, isFixture);
  }

  // Retry the same recording after a network or service failure, so the
  // teacher never has to record again.
  function retryBefore() {
    const mono = monoRef.current;
    const sampleRate = sampleRateRef.current;
    if (!mono || !sampleRate) return;
    setError("");
    setNote("");
    setCanRetryBefore(false);
    setBeforeSlow(false);
    setStep("working");
    void transcribeAndShow(mono, sampleRate, false);
  }

  async function transcribeAndShow(
    mono: Float32Array<ArrayBuffer>,
    sampleRate: number,
    isFixture: boolean,
  ) {
    setCanRetryBefore(false);
    setBeforeSlow(false);
    let nextWords: Word[];
    if (isFixture) {
      // Local test mode: the saved example's timings, no microphone, no
      // API call. localhost only.
      nextWords = FIXTURE_WORDS;
    } else {
      // Upload mono 16 kHz WAV.
      const upLen = Math.ceil((mono.length * 16000) / sampleRate);
      const off = new OfflineAudioContext(1, upLen, 16000);
      const upBuf = off.createBuffer(1, mono.length, sampleRate);
      upBuf.copyToChannel(mono, 0);
      const upSrc = off.createBufferSource();
      upSrc.buffer = upBuf;
      upSrc.connect(off.destination);
      upSrc.start();
      const upRendered = await off.startRendering();
      const wav = encodeWav(upRendered.getChannelData(0), 16000);

      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setError(NO_INTERNET);
        setCanRetryBefore(true);
        setStep("ready");
        return;
      }

      const slowTimer = setTimeout(() => setBeforeSlow(true), SLOW_NOTE_AFTER_MS);
      let res: Response;
      try {
        res = await fetchWithTimeout(
          "/api/transcribe",
          {
            method: "POST",
            headers: { "Content-Type": "audio/wav" },
            body: wav,
          },
          TRANSCRIBE_TIMEOUT_MS,
        );
      } catch (err) {
        clearTimeout(slowTimer);
        setBeforeSlow(false);
        setError(isAbortError(err) ? SLOW_CONNECTION : NO_INTERNET);
        setCanRetryBefore(true);
        setStep("ready");
        return;
      }
      clearTimeout(slowTimer);
      setBeforeSlow(false);
      let json: {
        text?: string;
        words?: Word[];
        error?: string;
        fallback?: string;
      } = {};
      try {
        json = await res.json();
      } catch {
        json = {};
      }
      if (!res.ok) {
        if (res.status === 413 || res.status === 400) {
          setError(String(json.error ?? "").includes("15") ? TOO_LONG : UNREADABLE);
          setCanRetryBefore(false);
        } else if (
          json.fallback === "saved-examples" &&
          typeof json.error === "string"
        ) {
          setError(json.error);
          setLimitHit(true);
          setCanRetryBefore(false);
        } else {
          setError(SERVICE_FAILED);
          setCanRetryBefore(true);
        }
        setStep("ready");
        return;
      }
      nextWords = Array.isArray(json.words) ? json.words : [];
      if (!String(json.text ?? "").trim() || nextWords.length === 0) {
        setError(NO_SPEECH);
        setCanRetryBefore(false);
        setStep("ready");
        return;
      }
      // A live session is counted only here: the new "before" recording was
      // transcribed successfully. Redoing the same step, silence and errors
      // never count, and the "after" recording is never blocked.
      const counted = countBeforeSuccess({
        isLocal,
        journeyCounted: journeyCountedRef.current,
        storage: window.localStorage,
      });
      journeyCountedRef.current = counted.journeyCounted;
      setSessionsUsed(counted.used);
    }
    setWords(nextWords);

    // Filter a copy of the recording with the m-350 settings.
    const filterOff = new OfflineAudioContext(1, mono.length, sampleRate);
    const fBuf = filterOff.createBuffer(1, mono.length, sampleRate);
    fBuf.copyToChannel(mono, 0);
    const fSrc = filterOff.createBufferSource();
    fSrc.buffer = fBuf;
    let node: AudioNode = fSrc;
    for (const qDb of M350_Q_DB) {
      const bq = filterOff.createBiquadFilter();
      bq.type = "lowpass";
      bq.frequency.value = M350_CUTOFF;
      bq.Q.value = qDb;
      node.connect(bq);
      node = bq;
    }
    node.connect(filterOff.destination);
    fSrc.start();
    const filteredBuffer = await filterOff.startRendering();
    const filtered = filteredBuffer.getChannelData(0);
    filteredRef.current = filtered;

    // The English word list was kicked off when recording started.
    try {
      englishRef.current = await loadEnglishWords();
    } catch {
      englishRef.current = null; // name check falls back to the old rule
    }

    // Beginner (A1) is chosen first; the level buttons switch after that.
    renderLevel(nextWords, 1);
    setStep("result");
    await playFromStart(levelBufferRef.current);
  }

  function startEdit(index: number) {
    if (step !== "result") return;
    setEditing(index);
    setEditText(words[index].word);
  }

  // The teacher says this word is a name: never lost at any level. Tapping
  // it again offers "Not a name" to undo.
  function markAsName() {
    if (editing === null) return;
    const next = words.map((w, i) =>
      i === editing ? { ...w, name: w.name ? undefined : true } : w,
    );
    clearFix();
    setWords(next);
    setReturnedIndices([]);
    setEditing(null);
    setEditText("");
    renderLevel(next, level);
  }

  // "My class knows this": unmuffles this word and its other forms right
  // away. Remembered in this browser only; saved examples ignore it.
  function markKnown() {
    if (editing === null) return;
    const target = cleanWord(words[editing].word);
    if (!target) return;
    const next = addKnownWord(window.localStorage, knownWords, target);
    clearFix();
    setKnownWords(next);
    setReturnedIndices([]);
    setEditing(null);
    setEditText("");
    renderLevel(words, level, next);
  }

  function unmarkKnown() {
    if (editing === null) return;
    const target = cleanWord(words[editing].word);
    const next = removeKnownWord(window.localStorage, knownWords, target);
    clearFix();
    setKnownWords(next);
    setReturnedIndices([]);
    setEditing(null);
    setEditText("");
    renderLevel(words, level, next);
  }

  function undoKnown(word: string) {
    const next = removeKnownWord(window.localStorage, knownWords, word);
    clearFix();
    setKnownWords(next);
    setReturnedIndices([]);
    renderLevel(words, level, next);
  }

  function saveEdit() {
    if (editing === null) return;
    const parts = editText.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) {
      setEditing(null);
      setEditText("");
      return;
    }
    const old = words[editing];
    const duration = old.end - old.start;
    const replacements: Word[] =
      parts.length === 1
        ? [{ word: parts[0], start: old.start, end: old.end }]
        : parts.map((part, i) => ({
            word: part,
            start: old.start + (duration * i) / parts.length,
            end: old.start + (duration * (i + 1)) / parts.length,
          }));
    const next = [...words.slice(0, editing), ...replacements, ...words.slice(editing + 1)];
    // A correction during playback stops the old sound; the Play buttons
    // then play the corrected version, so stale audio never continues.
    clearFix();
    setWords(next);
    setReturnedIndices([]);
    setEditing(null);
    setEditText("");
    renderLevel(next, level);
  }

  async function runFixIt() {
    if (step !== "result" || words.length === 0) return;
    stopPlayback();
    if (savedId) {
      // Saved example: the fix is pre-written and checked by the word list.
      setFixState("done");
      return;
    }
    clearFixedRecording();
    const token = ++fixTokenRef.current;
    setFixState("loading");
    setFixSlow(false);
    setFixMessage("");
    setFixResult(null);
    setFixOptionIndex(0);
    setOwnText("");
    setOwnLost([]);
    const sentence = words
      .map((w) => w.word)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    const names = words
      .filter((w) => w.name)
      .map((w) => w.word.replace(/[^A-Za-z']/g, ""));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const slowTimer = setTimeout(() => setFixSlow(true), FIX_SLOW_AFTER_MS);
    try {
      const res = await fetch("/api/fix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // 7 s: the server returns the best version so far instead of
        // starting another round.
        body: JSON.stringify({
          sentence,
          level,
          names,
          known: knownWords,
          deadlineMs: 7000,
        }),
        signal: controller.signal,
      });
      let json: Partial<FixResult> & { error?: string } = {};
      try {
        json = await res.json();
      } catch {
        json = {};
      }
      if (token !== fixTokenRef.current) return;
      if (!res.ok || typeof json.suggestion !== "string") {
        // Fix it failed or is capped: keep the teacher's result on screen
        // and let them write their own simpler sentence.
        setFixState("own");
        // A sentence that is too long is the teacher's to fix; anything
        // else (service down, capped, timed out) gets one plain message.
        setFixMessage(
          res.status === 400 && typeof json.error === "string" && json.error
            ? json.error
            : NO_SIMPLER,
        );
        setOwnText("");
        setOwnLost([]);
        return;
      }
      setFixResult(json as FixResult);
      setFixOptionIndex(0);
      setFixState("done");
    } catch (err) {
      if (token !== fixTokenRef.current) return;
      setFixState("own");
      setFixMessage(
        typeof navigator !== "undefined" && navigator.onLine === false && !isAbortError(err)
          ? "No internet connection. Check your connection and try again, or write your own simpler sentence."
          : NO_SIMPLER,
      );
      setOwnText("");
      setOwnLost([]);
    } finally {
      clearTimeout(timer);
      clearTimeout(slowTimer);
      setFixSlow(false);
    }
  }

  function renderFixed(
    nextWords: Word[],
    lvl: LevelKey,
    knownList: string[] = knownWords,
  ) {
    const mono = fixedMonoRef.current;
    const filtered = fixedFilteredRef.current;
    const sampleRate = fixedSampleRateRef.current;
    const ctx = ctxRef.current;
    if (!mono || !filtered || !sampleRate || !ctx || !fixedOriginalRef.current) return;
    const knownForms = savedId ? null : knownWordForms(knownList);
    const report = lostWordsAtLevel(nextWords, lvl, englishRef.current, knownForms);
    setFixedLostIndices(report.indices);
    if (report.lost.length === 0) {
      fixedLevelBufferRef.current = fixedOriginalRef.current;
      return;
    }
    const windows = muffleWindows(nextWords, report.indices, mono.length / sampleRate);
    const out = applyMuffle(mono, filtered, windows, sampleRate);
    const buffer = ctx.createBuffer(1, out.length, sampleRate);
    buffer.copyToChannel(out, 0);
    fixedLevelBufferRef.current = buffer;
  }

  function updateOwnText(value: string) {
    setOwnText(value);
    const tokens = value.trim().split(/\s+/).filter(Boolean);
    const report = lostWordsAtLevel(
      tokens.map((word) => ({ word })),
      level,
      englishRef.current,
      activeKnownForms,
    );
    setOwnLost(report.lost.map((l: { word: string }) => l.word));
  }

  function startOwnRecording() {
    const text = ownText.replace(/\s+/g, " ").trim();
    if (!text) return;
    const tokens = text.split(" ").map((word) => ({ word }));
    const report = lostWordsAtLevel(tokens, level, englishRef.current, activeKnownForms);
    const option: FixResult = {
      suggestion: text,
      hints: [],
      lost: report.lost.map((l: { word: string; level: number | null }) => ({
        word: l.word,
        level: l.level,
        levelName: null,
      })),
      unhintedLost: report.lost.map((l: { word: string }) => l.word),
    };
    setFixResult(option);
    setFixOptionIndex(0);
    setFixState("done");
    void startFixedRecording(option);
  }

  async function startFixedRecording(override?: FixResult) {
    if (!override && fixState !== "done") return;
    stopPlayback();
    setFixedError("");
    setFixedNote("");
    ensureCtx();
    setAudioSession("play-and-record");
    void loadEnglishWords().catch(() => {});
    if (isLocal && fixture) {
      clearFixedRecording();
      const token = fixedTokenRef.current;
      setFixedStep("working");
      try {
        const ctx = ensureCtx();
        const res = await fetch(FIXTURE_AUDIO_URL);
        if (!res.ok) throw new Error("fixture audio unavailable");
        const decoded = await decodeAudio(ctx, await res.arrayBuffer());
        await processFixedDecoded(decoded, true, token);
      } catch {
        if (token !== fixedTokenRef.current) return;
        setFixedError(UNREADABLE);
        setFixedStep("idle");
      }
      return;
    }
    const attempt = fixedTokenRef.current;
    const prevStep = fixedStep;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { autoGainControl: true, channelCount: 1 },
      });
    } catch (err) {
      if (attempt !== fixedTokenRef.current) return;
      // Keep any previous result on screen; only show the mic message.
      setFixedError(friendlyMicError(err));
      if (prevStep === "working" || prevStep === "recording") setFixedStep("idle");
      return;
    }
    if (attempt !== fixedTokenRef.current) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    // The microphone opened: only now replace the previous after recording.
    clearFixedRecording();
    const token = fixedTokenRef.current;
    fixedStreamRef.current = stream;
    startMeter(stream);
    const mimeType = pickMimeType();
    fixedMimeRef.current = mimeType;
    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
    } catch {
      recorder = new MediaRecorder(stream);
    }
    fixedRecorderRef.current = recorder;
    fixedChunksRef.current = [];
    fixedStoppedAtLimitRef.current = false;
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) fixedChunksRef.current.push(e.data);
    };
    recorder.onstop = () => void finishFixedRecording(token);
    recorder.start();
    setFixedElapsed(0);
    setFixedStep("recording");
    fixedTickRef.current = setInterval(() => {
      setFixedElapsed((e) => Math.min(MAX_SECONDS, Math.round((e + 0.1) * 10) / 10));
    }, 100);
    fixedLimitTimerRef.current = setTimeout(() => {
      fixedStoppedAtLimitRef.current = true;
      const rec = fixedRecorderRef.current;
      if (rec && rec.state !== "inactive") rec.stop();
    }, MAX_SECONDS * 1000);
  }

  function stopFixedRecording() {
    stopFixedTimers();
    stopMeter();
    const recorder = fixedRecorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }

  async function finishFixedRecording(token: number) {
    stopFixedTimers();
    stopMeter();
    setFixedStep("working");
    fixedStreamRef.current?.getTracks().forEach((t) => t.stop());
    fixedStreamRef.current = null;
    setFixedNote(
      fixedStoppedAtLimitRef.current ? "Keep it to one instruction (15 seconds max)." : "",
    );
    try {
      const ctx = ensureCtx();
      const blob = new Blob(fixedChunksRef.current, {
        type: fixedRecorderRef.current?.mimeType || fixedMimeRef.current || "audio/webm",
      });
      if (blob.size === 0) {
        setFixedError(TOO_SHORT);
        setFixedStep("idle");
        return;
      }
      let decoded: AudioBuffer;
      try {
        decoded = await decodeAudio(ctx, await blob.arrayBuffer());
      } catch {
        setFixedError(UNREADABLE);
        setFixedStep("idle");
        return;
      }
      await processFixedDecoded(decoded, false, token);
    } catch {
      if (token !== fixedTokenRef.current) return;
      setFixedError(UNREADABLE);
      setFixedStep("idle");
    }
  }

  // The teacher's own recording of the new sentence: transcribe it and
  // muffle the words they actually said at the chosen level.
  async function processFixedDecoded(
    decoded: AudioBuffer,
    isFixture: boolean,
    token: number,
  ) {
    const ctx = ensureCtx();
    const maxSamples = Math.floor(MAX_SECONDS * decoded.sampleRate);
    const length = Math.min(decoded.length, maxSamples);
    const mono = new Float32Array(length);
    for (let c = 0; c < decoded.numberOfChannels; c++) {
      const data = decoded.getChannelData(c);
      for (let i = 0; i < length; i++) mono[i] += data[i] / decoded.numberOfChannels;
    }
    const sampleRate = decoded.sampleRate;
    if (mono.length / sampleRate < MIN_SECONDS) {
      setFixedError(TOO_SHORT);
      setFixedStep("idle");
      return;
    }
    const original = ctx.createBuffer(1, mono.length, sampleRate);
    original.copyToChannel(mono, 0);
    fixedOriginalRef.current = original;
    fixedMonoRef.current = mono;
    fixedSampleRateRef.current = sampleRate;
    await transcribeFixedAndShow(mono, sampleRate, isFixture, token);
  }

  function retryFixed() {
    const mono = fixedMonoRef.current;
    const sampleRate = fixedSampleRateRef.current;
    if (!mono || !sampleRate) return;
    setFixedError("");
    setFixedNote("");
    setFixedCanRetry(false);
    setFixedSlow(false);
    setFixedStep("working");
    void transcribeFixedAndShow(mono, sampleRate, false, fixedTokenRef.current);
  }

  async function transcribeFixedAndShow(
    mono: Float32Array<ArrayBuffer>,
    sampleRate: number,
    isFixture: boolean,
    token: number,
  ) {
    setFixedCanRetry(false);
    setFixedSlow(false);
    let nextWords: Word[];
    if (isFixture) {
      nextWords = FIXTURE_WORDS;
    } else {
      const upLen = Math.ceil((mono.length * 16000) / sampleRate);
      const off = new OfflineAudioContext(1, upLen, 16000);
      const upBuf = off.createBuffer(1, mono.length, sampleRate);
      upBuf.copyToChannel(mono, 0);
      const upSrc = off.createBufferSource();
      upSrc.buffer = upBuf;
      upSrc.connect(off.destination);
      upSrc.start();
      const upRendered = await off.startRendering();
      const wav = encodeWav(upRendered.getChannelData(0), 16000);
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setFixedError(NO_INTERNET);
        setFixedCanRetry(true);
        setFixedStep("idle");
        return;
      }
      const slowTimer = setTimeout(() => setFixedSlow(true), SLOW_NOTE_AFTER_MS);
      let res: Response;
      try {
        res = await fetchWithTimeout(
          "/api/transcribe",
          {
            method: "POST",
            headers: { "Content-Type": "audio/wav" },
            body: wav,
          },
          TRANSCRIBE_TIMEOUT_MS,
        );
      } catch (err) {
        clearTimeout(slowTimer);
        setFixedSlow(false);
        if (token !== fixedTokenRef.current) return;
        setFixedError(isAbortError(err) ? SLOW_CONNECTION : NO_INTERNET);
        setFixedCanRetry(true);
        setFixedStep("idle");
        return;
      }
      clearTimeout(slowTimer);
      setFixedSlow(false);
      let json: {
        text?: string;
        words?: Word[];
        error?: string;
        fallback?: string;
      } = {};
      try {
        json = await res.json();
      } catch {
        json = {};
      }
      if (token !== fixedTokenRef.current) return;
      if (!res.ok) {
        if (res.status === 413 || res.status === 400) {
          setFixedError(String(json.error ?? "").includes("15") ? TOO_LONG : UNREADABLE);
          setFixedCanRetry(false);
        } else if (
          json.fallback === "saved-examples" &&
          typeof json.error === "string"
        ) {
          setFixedError(json.error);
          setFixedCanRetry(false);
        } else {
          setFixedError(SERVICE_FAILED);
          setFixedCanRetry(true);
        }
        setFixedStep("idle");
        return;
      }
      nextWords = Array.isArray(json.words) ? json.words : [];
      if (!String(json.text ?? "").trim() || nextWords.length === 0) {
        setFixedError(NO_SPEECH);
        setFixedCanRetry(false);
        setFixedStep("idle");
        return;
      }
    }
    if (token !== fixedTokenRef.current) return;

    const filterOff = new OfflineAudioContext(1, mono.length, sampleRate);
    const fBuf = filterOff.createBuffer(1, mono.length, sampleRate);
    fBuf.copyToChannel(mono, 0);
    const fSrc = filterOff.createBufferSource();
    fSrc.buffer = fBuf;
    let node: AudioNode = fSrc;
    for (const qDb of M350_Q_DB) {
      const bq = filterOff.createBiquadFilter();
      bq.type = "lowpass";
      bq.frequency.value = M350_CUTOFF;
      bq.Q.value = qDb;
      node.connect(bq);
      node = bq;
    }
    node.connect(filterOff.destination);
    fSrc.start();
    const filteredBuffer = await filterOff.startRendering();
    fixedFilteredRef.current = filteredBuffer.getChannelData(0);
    try {
      englishRef.current = await loadEnglishWords();
    } catch {
      englishRef.current = null;
    }
    if (token !== fixedTokenRef.current) return;
    setFixedWords(nextWords);
    renderFixed(nextWords, level);
    setFixedStep("result");
    await playFromStart(fixedLevelBufferRef.current, "fixed");
  }

  // Blur each lost word from the moment its sound is muffled (its Scribe
  // start minus the 30 ms pad, the same edge the audio uses).
  const mainPlaying = playing && playingKind === "main";
  const fixedPlaying = playing && playingKind === "fixed";
  const blurAt = (i: number) => Math.max(0, words[i].start - M350_PAD);
  const blurredNow = mainPlaying
    ? lostIndices.filter((i) => blurAt(i) <= playTime)
    : [];
  const speakingIndex = mainPlaying
    ? words.findIndex(
        (w) => playTime >= w.start - M350_PAD && playTime < w.end + M350_PAD,
      )
    : -1;
  const fixedBlurredNow = fixedPlaying
    ? fixedLostIndices.filter(
        (i) => Math.max(0, fixedWords[i].start - M350_PAD) <= playTime,
      )
    : [];
  const currentOption: FixOption | null = fixResult
    ? fixOptionIndex === 0
      ? fixResult
      : (fixResult.alternatives?.[fixOptionIndex - 1] ?? fixResult)
    : null;
  const onlyObjects =
    currentOption !== null &&
    currentOption.lost.length > 0 &&
    currentOption.unhintedLost.length === 0 &&
    currentOption.lost.length >= lostIndices.length;
  const hintNorms = new Set((currentOption?.hints ?? []).map((h) => normFixWord(h.word)));
  const allShown =
    fixedLostIndices.length > 0 &&
    fixedLostIndices.every((i) => hintNorms.has(normFixWord(fixedWords[i].word)));
  const ownTokens = ownText.trim().split(/\s+/).filter(Boolean);

  const stepText =
    step === "ready"
      ? "Ready. Tap Record and say one instruction."
      : step === "recording"
        ? `Recording… ${elapsed.toFixed(1)}s / ${MAX_SECONDS}s`
        : step === "working"
          ? exampleLoading
            ? "Loading the saved example…"
            : "Working… turning your recording into text."
          : playing
            ? playingKind === "fixed"
              ? "Playing your new sentence…"
              : `Playing the ${levelLabel(level).toLowerCase()} version…`
            : "Done. Tap a word to correct it, then play.";

  const lessonClear =
    step === "result" &&
    fixedStep === "result" &&
    fixedWords.length > 0 &&
    fixedLostIndices.length === 0;

  // A live recording of the teacher's own voice is on screen, being made,
  // or kept for a retry after an error.
  const hasLiveRecording =
    !savedId &&
    (step === "recording" || step === "working" || words.length > 0 || canRetryBefore);

  // Browser Back: on any screen after the first, Back returns to the first
  // screen. If a live recording would be lost, ask first. Reloading or
  // closing the tab with a live recording also asks.
  const backRef = useRef({ active: false, live: false, goHome: () => {} });
  const pushedRef = useRef(false);
  useEffect(() => {
    backRef.current = {
      active: step !== "ready" || Boolean(error) || sessionBlocked,
      live: hasLiveRecording,
      goHome,
    };
  });
  useEffect(() => {
    if (step !== "ready" && !pushedRef.current) {
      window.history.pushState({ hh: "screen" }, "");
      pushedRef.current = true;
    }
  }, [step]);
  useEffect(() => {
    const onPop = () => {
      const g = backRef.current;
      if (!g.active) {
        pushedRef.current = false;
        return;
      }
      if (
        g.live &&
        !window.confirm("Leave this recording? It will be lost.")
      ) {
        window.history.pushState({ hh: "screen" }, "");
        return;
      }
      pushedRef.current = false;
      g.goHome();
    };
    const onUnload = (e: BeforeUnloadEvent) => {
      if (!backRef.current.live) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, []);

  function confirmGoHome() {
    if (hasLiveRecording && !window.confirm("Leave this recording? It will be lost.")) return;
    goHome();
  }

  const header = (
    <header className="top">
      <span className={`logo${lessonClear ? " logo-clear" : ""}`} aria-label="Half Heard">
        <span className="logo-half">Half</span>{" "}
        <span className="logo-heard" aria-hidden="true">Heard</span>
      </span>
      {(step !== "ready" || error || sessionBlocked) && (
        <button type="button" className="top-link" onClick={confirmGoHome}>
          Start again
        </button>
      )}
    </header>
  );

  const footer = (
    <footer className="foot">
      <p>A simulation. Real learners differ.</p>
      <p>
        <Link href="/about">About</Link>
      </p>
      {isLocal && (
        <details className="local">
          <summary>Local test controls</summary>
          <label htmlFor="test-sentence">Test sentence</label>
          <select
            id="test-sentence"
            value={testId}
            onChange={(e) => setTestId(e.target.value)}
            disabled={step === "recording" || step === "working"}
          >
            {TEST_SENTENCES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.id} — {t.sentence}
              </option>
            ))}
          </select>
          <p>
            <small>{selected.note}</small>
          </p>
          <p>
            <label>
              <input
                type="checkbox"
                checked={fixture}
                onChange={(e) => {
                  localStorage.setItem("hh-fixture", e.target.checked ? "1" : "0");
                  window.dispatchEvent(new Event("hh-fixture-change"));
                }}
              />{" "}
              Use the saved example as the recording (local test mode)
            </label>
          </p>
          <p>
            <small>
              Live sessions used in this browser: {sessionsUsed} of 2
            </small>{" "}
            <button
              type="button"
              className="small-button"
              onClick={() => {
                resetLiveSessions(window.localStorage);
                setSessionsUsed(0);
                setSessionBlocked(false);
              }}
            >
              Reset live sessions
            </button>
          </p>
        </details>
      )}
    </footer>
  );

  const secondsLeft = (t: number) => {
    const left = Math.max(0, Math.ceil(MAX_SECONDS - t));
    return `${left} ${left === 1 ? "second" : "seconds"} left`;
  };

  const soundBars = (
    <div className="bars" ref={levelBarRef} role="img" aria-label="Live sound level">
      {[0.45, 0.75, 1, 0.8, 0.55, 0.9, 0.6].map((k, i) => (
        <span key={i} style={{ "--k": k } as React.CSSProperties} />
      ))}
    </div>
  );

  // A sentence as plain words on the board, with each hint right beside
  // the word it belongs to (first match only).
  function boardSentence(text: string, hints: FixHint[] = []) {
    const left = new Map(hints.map((h) => [normFixWord(h.word), h.hint]));
    return text
      .split(/\s+/)
      .filter(Boolean)
      .map((tok, i) => {
        const key = normFixWord(tok);
        const hint = left.get(key);
        if (hint) left.delete(key);
        return (
          <Fragment key={`${tok}-${i}`}>
            <span className="word">{tok}</span>{" "}
            {hint && (
              <>
                <span className="hint-chip">{capFirst(hint)}</span>{" "}
              </>
            )}
          </Fragment>
        );
      });
  }

  // While recording the new version, show only the new sentence, very large.
  if (
    step === "result" &&
    currentOption &&
    (fixedStep === "recording" || fixedStep === "working")
  ) {
    return (
      <div className="app">
        {header}
        <p className="sr-only" aria-live="polite">
          {fixedStep === "recording" ? "Recording your new sentence." : "Working… turning your new sentence into text."}
        </p>
        <section className="screen result">
          <p className="eyebrow">Say this</p>
          <div className="board">
            <div className="words flow say-it">{boardSentence(capFirst(currentOption.suggestion))}</div>
          </div>
          {fixedStep === "recording" ? (
            <div className="act">
              {soundBars}
              <p className="timer">{secondsLeft(fixedElapsed)}</p>
              {micQuiet && (
                <p className="quiet-note" role="status">
                  Move closer to the microphone
                </p>
              )}
              <button type="button" className="primary" onClick={stopFixedRecording}>
                Stop
              </button>
            </div>
          ) : (
            <div className="act">
              <p className="working-text" aria-live="polite">
                Turning your new sentence into text…
              </p>
              {fixedSlow && (
                <p className="small" role="status">
                  Still working… slow connections can take a little longer.
                </p>
              )}
            </div>
          )}
        </section>
      </div>
    );
  }

  const showCompare =
    step === "result" && fixedStep === "result" && fixedWords.length > 0;
  const showFix =
    step === "result" && !showCompare && lostIndices.length > 0 && fixState !== "idle";
  const showHear = step === "result" && !showCompare && !showFix && words.length > 0;
  const showError = step === "ready" && (Boolean(error) || sessionBlocked);
  const clipOk = showCompare && canMakeClip();
  const exampleLinks = (skip?: SavedExampleId) => (
    <>
      {skip !== "scissors" && (
        <button
          type="button"
          className="link-btn"
          onClick={() => void openSavedExample("scissors")}
        >
          Try the scissors example
        </button>
      )}
      {skip !== "stomach" && (
        <button
          type="button"
          className="link-btn"
          onClick={() => void openSavedExample("stomach")}
        >
          Try the stomach ache example
        </button>
      )}
    </>
  );
  const sentenceText = words.map((w) => w.word).join(" ");

  return (
    <div className="app">
      {header}
      <p className="sr-only" aria-live="polite">
        {stepText}
      </p>

      {step === "ready" && !showError && (
        <section className="screen home">
          <div className="home-head">
            <h1 className="headline">Hear which words your students may miss.</h1>
            <p className="lead">
              Say one instruction. We&rsquo;ll muffle the words a beginner may not know.
            </p>
          </div>
          <div
            className="board sample"
            role="img"
            aria-label="Example: Could you grab the scissors from the drawer and cut along the dotted line? The words grab, scissors, drawer and dotted blur, because a beginner may not know them."
          >
            <p className="board-label" aria-hidden="true">A beginner may hear</p>
            <p className="words" aria-hidden="true">
              {SAMPLE_WORDS.map((w, i) => (
                <span key={i} className={`word${SAMPLE_LOST.has(i) ? " lost" : ""}`}>
                  {w}
                </span>
              ))}
            </p>
          </div>
          <div className="act">
            <button type="button" className="primary" onClick={() => void startRecording()}>
              Record
            </button>
            <button
              type="button"
              className="link-btn"
              onClick={() => void openSavedExample("scissors")}
            >
              Hear an example
            </button>
            {note && <p className="small">{note}</p>}
          </div>
        </section>
      )}

      {showError && (
        <section className="screen result">
          <div className="message" role="alert">
            {sessionBlocked ? (
              <p>
                You&rsquo;ve tried the two live sessions in this browser. You
                can still hear the saved examples.
              </p>
            ) : (
              <p>{error}</p>
            )}
          </div>
          {note && <p className="small">{note}</p>}
          <div className="act">
            {sessionBlocked || limitHit ? (
              <>
                <button
                  type="button"
                  className="primary"
                  onClick={() => void openSavedExample("scissors")}
                >
                  Hear an example
                </button>
                <p className="links">{exampleLinks("scissors")}</p>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="primary"
                  onClick={() =>
                    canRetryBefore ? retryBefore() : void startRecording()
                  }
                >
                  {canRetryBefore ? "Try again with this recording" : "Try again"}
                </button>
                <p className="links">{exampleLinks()}</p>
              </>
            )}
          </div>
        </section>
      )}

      {step === "recording" && (
        <section className="screen result">
          <p className="eyebrow">Recording</p>
          <h1 className="prompt">Say one instruction to your class.</h1>
          <div className="act">
            {soundBars}
            <p className="timer">{secondsLeft(elapsed)}</p>
            {micQuiet && (
              <p className="quiet-note" role="status">
                Move closer to the microphone
              </p>
            )}
            <button type="button" className="primary" onClick={stopRecording}>
              Stop
            </button>
          </div>
        </section>
      )}

      {step === "working" && (
        <section className="screen result">
          <div className="board pending" aria-hidden="true">
            <div className="pending-lines">
              <span />
              <span />
              <span />
            </div>
          </div>
          <div className="act">
            <p className="working-text" aria-live="polite">
              {exampleLoading
                ? "Loading the saved example…"
                : "Turning your recording into text…"}
            </p>
            {beforeSlow && !exampleLoading && (
              <p className="small" role="status">
                Still working… slow connections can take a little longer.
              </p>
            )}
          </div>
        </section>
      )}

      {showHear && (
        <section className="screen result">
          {savedId && <p className="eyebrow">Saved example</p>}
          <div className="board">
            <div className="words">
              {words.map((w, i) => {
                const cls = ["word"];
                if (lostIndices.includes(i)) cls.push("lost");
                if (blurredNow.includes(i)) cls.push("blurred");
                if (speakingIndex === i) cls.push("speaking");
                if (returnedIndices.includes(i)) cls.push("returned");
                if (w.name) cls.push("name");
                if (editing === i) cls.push("editing");
                if (savedId) {
                  return (
                    <span key={`${w.word}-${i}`} className={cls.join(" ")}>
                      {w.word}
                    </span>
                  );
                }
                return (
                  <button
                    key={`${w.word}-${i}`}
                    type="button"
                    className={cls.join(" ")}
                    aria-haspopup="dialog"
                    title={
                      w.name
                        ? "Name — never muffled"
                        : isKnownWord(w.word, activeKnownForms)
                          ? "Your class knows this"
                          : undefined
                    }
                    onClick={() => {
                      setLevelsOpen(false);
                      startEdit(i);
                    }}
                  >
                    {w.word}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="under-board">
            {allClear ? (
              <p className="count">Nice and clear!</p>
            ) : (
              lostIndices.length > 0 && (
                <p className="count">{missingLine(level, lostIndices.length)}</p>
              )
            )}
            {returnedIndices.length > 0 && (
              <p className="small">
                Back at this level: {returnedIndices.map((i) => words[i].word).join(", ")}
              </p>
            )}
            {!savedId && knownWords.length > 0 && (
              <p className="small">
                Your class knows:{" "}
                {knownWords.map((w, i) => (
                  <Fragment key={`${w}-${i}`}>
                    {i > 0 ? ", " : ""}
                    <button
                      type="button"
                      className="link-btn"
                      aria-label={`Undo: your class knows ${w}`}
                      onClick={() => undoKnown(w)}
                    >
                      {w} (undo)
                    </button>
                  </Fragment>
                ))}
              </p>
            )}
          </div>

          <div className="act">
            {needsTap && !playing ? (
              <button
                type="button"
                className="primary"
                onClick={() => void playFromStart(levelBufferRef.current)}
              >
                Play
              </button>
            ) : allClear ? (
              <button
                type="button"
                className="primary"
                onClick={() => void startRecording()}
              >
                Try another
              </button>
            ) : (
              <button
                type="button"
                className="primary"
                onClick={() => {
                  setLevelsOpen(false);
                  void runFixIt();
                }}
              >
                Make it simpler
              </button>
            )}
            <p className="links">
              {!(needsTap && !playing) && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => void playFromStart(levelBufferRef.current)}
                >
                  Play again
                </button>
              )}
              {savedId ? (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => void playFromStart(originalRef.current)}
                >
                  Play original
                </button>
              ) : (
                <button
                  type="button"
                  className="link-btn"
                  aria-haspopup="dialog"
                  aria-expanded={levelsOpen}
                  onClick={() => {
                    setEditing(null);
                    setLevelsOpen((o) => !o);
                  }}
                >
                  {levelLabel(level)} <span className="chev" aria-hidden="true" />
                </button>
              )}
            </p>
            {note && <p className="small">{note}</p>}
            {error && (
              <div className="message" role="alert">
                <p>{error}</p>
              </div>
            )}
          </div>

          {!savedId && levelsOpen && (
            <div className="overlay" onClick={() => setLevelsOpen(false)}>
              <div
                className="sheet"
                role="dialog"
                aria-label="Learner level"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setLevelsOpen(false);
                }}
              >
                <p className="sheet-title">Hear it as</p>
                <div className="levels" role="group" aria-label="Learner level">
                  {LEVEL_BUTTONS.map((b) => (
                    <button
                      key={b.key}
                      type="button"
                      className="level"
                      aria-pressed={level === b.key}
                      autoFocus={level === b.key}
                      onClick={() => selectLevel(b.key)}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
                <p className="links">
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => void playFromStart(originalRef.current)}
                  >
                    Play original
                  </button>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => {
                      setLevelsOpen(false);
                      void startRecording();
                    }}
                  >
                    Record again
                  </button>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => setLevelsOpen(false)}
                  >
                    Close
                  </button>
                </p>
              </div>
            </div>
          )}

          {!savedId && editing !== null && words[editing] && (
            <div
              className="overlay"
              onClick={() => {
                setEditing(null);
                setEditText("");
              }}
            >
              <div
                className="sheet"
                role="dialog"
                aria-label={`Options for ${words[editing].word}`}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setEditing(null);
                    setEditText("");
                  }
                }}
              >
                <p className="sheet-title">
                  &ldquo;{cleanWord(words[editing].word) || words[editing].word}&rdquo;
                </p>
                <div className="sheet-options">
                  {(lostIndices.includes(editing) ||
                    isKnownWord(words[editing].word, activeKnownForms)) && (
                    <button
                      type="button"
                      className="ghost"
                      autoFocus
                      onClick={
                        isKnownWord(words[editing].word, activeKnownForms)
                          ? unmarkKnown
                          : markKnown
                      }
                    >
                      {isKnownWord(words[editing].word, activeKnownForms)
                        ? "My class doesn't know this"
                        : "My class knows this"}
                    </button>
                  )}
                  <button
                    type="button"
                    className="ghost"
                    autoFocus={
                      !(
                        lostIndices.includes(editing) ||
                        isKnownWord(words[editing].word, activeKnownForms)
                      )
                    }
                    onClick={markAsName}
                  >
                    {words[editing].name ? "Not a name" : "This is a name"}
                  </button>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveEdit();
                  }}
                >
                  <input
                    aria-label={`Correct word ${editing + 1}`}
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                  />
                  <button type="submit" className="ghost">
                    Save
                  </button>
                </form>
                <p className="word-edit-hint">
                  Did we mishear you? Fix the text here. Your recording stays the same.
                </p>
                <p className="links">
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => {
                      setEditing(null);
                      setEditText("");
                      void startRecording();
                    }}
                  >
                    Said it differently? Record again
                  </button>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => {
                      setEditing(null);
                      setEditText("");
                    }}
                  >
                    Cancel
                  </button>
                </p>
              </div>
            </div>
          )}
        </section>
      )}

      {showFix && (
        <section className="screen result">
          <p className="eyebrow">
            {savedId ? "Saved example · Try saying" : fixState === "own" ? "Your simpler sentence" : "Try saying"}
          </p>

          {fixState === "loading" && (
            <>
              <div className="board dim">
                <p className="words">
                  <span className="word">{sentenceText}</span>
                </p>
              </div>
              <div className="act">
                <p className="working-text" aria-live="polite">
                  {fixSlow
                    ? "Still working… this can take a few more seconds on a slow connection."
                    : "Finding simpler words…"}
                </p>
              </div>
            </>
          )}

          {fixState === "own" && (
            <>
              {fixMessage && (
                <div className="message" role="alert">
                  <p>{fixMessage}</p>
                </div>
              )}
              <label htmlFor="own-sentence" className="sr-only">
                Your simpler sentence
              </label>
              <textarea
                id="own-sentence"
                className="board own-sentence"
                rows={3}
                maxLength={500}
                placeholder="Type a simpler sentence"
                value={ownText}
                onChange={(e) => updateOwnText(e.target.value)}
              />
              <div className="under-board">
                <p className="small" aria-live="polite">
                  {ownTokens.length === 0
                    ? "Type a simpler sentence to see which words would be lost."
                    : ownLost.length === 0
                      ? `Nothing would be lost at ${levelLabel(level)}.`
                      : `${levelLabel(level)} may miss ${ownLost.length} of these ${ownTokens.length} words: ${ownLost.join(", ")}`}
                </p>
              </div>
              <div className="act">
                <button
                  type="button"
                  className="primary"
                  disabled={ownTokens.length === 0}
                  onClick={startOwnRecording}
                >
                  Say it yourself
                </button>
                <p className="links">
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => void runFixIt()}
                  >
                    {fixMessage ? "Try again" : "Get a suggestion"}
                  </button>
                  <button type="button" className="link-btn" onClick={() => clearFix()}>
                    Back
                  </button>
                </p>
              </div>
            </>
          )}

          {fixState === "done" && currentOption && (
            <>
              <div className="board">
                <p className="words flow">
                  {boardSentence(capFirst(currentOption.suggestion), currentOption.hints)}
                </p>
              </div>
              <div className="under-board">
                <p className="count">
                  {currentOption.lost.length === 0
                    ? "Nice and clear!"
                    : missingLine(level, currentOption.lost.length)}
                </p>
                {onlyObjects && <p className="small">Your sentence is already good. Just show these.</p>}
                {fixResult?.message && <p className="small">{fixResult.message}</p>}
                {currentOption.lost.length > 0 && currentOption.hints.length === 0 && (
                  <p className="small">
                    Still hard at this level: {currentOption.lost.map((l) => l.word).join(", ")}.
                  </p>
                )}
              </div>
              <div className="act">
                {savedId ? (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => {
                      stopPlayback();
                      setFixedStep("result");
                    }}
                  >
                    Hear the new version
                  </button>
                ) : fixedError && fixedCanRetry ? (
                  <button type="button" className="primary" onClick={retryFixed}>
                    Try again with this recording
                  </button>
                ) : (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => void startFixedRecording()}
                  >
                    Say it yourself
                  </button>
                )}
                <p className="links">
                  {fixOptionIndex < (fixResult?.alternatives?.length ?? 0) && (
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => {
                        stopPlayback();
                        clearFixedRecording();
                        setFixOptionIndex((i) => i + 1);
                      }}
                    >
                      Another idea
                    </button>
                  )}
                  {!savedId && (
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => {
                        stopPlayback();
                        setFixMessage("");
                        setOwnText("");
                        setOwnLost([]);
                        setFixState("own");
                      }}
                    >
                      Write my own
                    </button>
                  )}
                  <button type="button" className="link-btn" onClick={() => clearFix()}>
                    Back
                  </button>
                </p>
                {fixedNote && <p className="small">{fixedNote}</p>}
                {fixedError && (
                  <div className="message" role="alert">
                    <p>{fixedError}</p>
                    <p className="links">{exampleLinks()}</p>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {showCompare && (
        <section className="screen result compare">
          {savedId && <p className="eyebrow">Saved example</p>}
          <p className="drop">
            <span className="sr-only">{levelLabel(level)}: </span>
            {dropLine(lostIndices.length, fixedLostIndices.length)}
          </p>
          <p className="lead">
            {compareLine(
              lostIndices.length,
              fixedLostIndices.length,
              fixedLostIndices.map((i) => fixedWords[i].word),
              allShown,
              currentOption?.hints ?? [],
            )}
          </p>
          <div className="compare-grid">
            <div className="compare-card before-card">
              <p className="card-label">
                Before <span>· {lostIndices.length} missed</span>
              </p>
              <p className={`sentence before-sentence${compareSharp ? " sharp" : ""}`}>
                {words.map((w, i) => {
                  const cls = ["word", "fixed-word"];
                  if (lostIndices.includes(i)) cls.push("lost", "blurred");
                  return (
                    <Fragment key={`${w.word}-${i}`}>
                      <span className={cls.join(" ")}>{w.word}</span>{" "}
                    </Fragment>
                  );
                })}
              </p>
            </div>
            <div className="board compare-card after-card">
              <p className="card-label">
                Now <span>· {fixedLostIndices.length} missed</span>
              </p>
              <p className="sentence after-sentence">
                {fixedWords.map((w, i) => {
                  const cls = ["word", "fixed-word"];
                  if (fixedLostIndices.includes(i)) cls.push("lost");
                  if (fixedBlurredNow.includes(i)) cls.push("blurred");
                  return (
                    <Fragment key={`${w.word}-${i}`}>
                      <span className={cls.join(" ")}>{w.word}</span>{" "}
                    </Fragment>
                  );
                })}
              </p>
            </div>
          </div>
          <div className="act">
            {fixedError && fixedCanRetry ? (
              <button type="button" className="primary" onClick={retryFixed}>
                Try again with this recording
              </button>
            ) : clipOk ? (
              <ShareClip
                primary
                beforeBufferRef={levelBufferRef}
                beforeWords={words}
                beforeLost={lostIndices}
                afterBufferRef={fixedLevelBufferRef}
                afterWords={fixedWords}
                afterLost={fixedLostIndices}
                suggestion={currentOption?.suggestion ?? ""}
                levelName={levelLabel(level)}
                ensureCtx={ensureCtx}
              />
            ) : (
              <button type="button" className="primary" onClick={() => void playBoth()}>
                Play both
              </button>
            )}
            <p className="links">
              {clipOk && (
                <button type="button" className="link-btn" onClick={() => void playBoth()}>
                  {playingKind === "main"
                    ? "Playing the first sentence…"
                    : playingKind === "fixed"
                      ? "Playing the new sentence…"
                      : "Play both"}
                </button>
              )}
              {savedId ? (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => void openSavedExample(nextSavedExample())}
                >
                  Another example
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => void startFixedRecording()}
                  >
                    Say it again
                  </button>
                  <button type="button" className="link-btn" onClick={() => clearFix()}>
                    Change level
                  </button>
                </>
              )}
            </p>
            {fixedNote && <p className="small">{fixedNote}</p>}
            {fixedError && (
              <div className="message" role="alert">
                <p>{fixedError}</p>
              </div>
            )}
            {error && (
              <div className="message" role="alert">
                <p>{error}</p>
              </div>
            )}
          </div>
        </section>
      )}

      {footer}
    </div>
  );
}
