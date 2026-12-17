"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { encodeWav } from "../lib/wav.mjs";
import { M350_CUTOFF, M350_Q_DB } from "../lib/biquad.mjs";
import { M350_PAD, applyMuffle, muffleWindows } from "../lib/muffle.mjs";
import { LEVEL_NAMES, lostWordsAtLevel } from "../lib/word-levels.mjs";
import { TEST_SENTENCES } from "../lib/test-sentences";
import { FIXTURE_AUDIO_URL, FIXTURE_WORDS } from "../lib/local-fixture";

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

function compareText(before: number, now: number, showing: boolean) {
  const b = `${before} ${before === 1 ? "word" : "words"} lost`;
  if (now === 0) return `Before: ${b}. Now: 0. Clear!`;
  const n = `${now} ${now === 1 ? "word" : "words"} lost`;
  if (now < before) {
    return `Before: ${b}. Now: ${n}${showing ? ", and you're showing it." : "."}`;
  }
  if (now === before) {
    return `Before: ${b}. Now: ${n}. That's not simpler yet — try saying the simpler version again.`;
  }
  return `Before: ${b}. Now: ${n}. That one has more hard words, so it isn't simpler yet — try saying the simpler version again.`;
}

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
  "No internet connection. Check your connection and try again.";
const SERVICE_FAILED =
  "The speech-to-text service isn't responding right now. Please try again in a moment.";
const UNREADABLE =
  "We couldn't read that recording. Please try again.";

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
  const [muffledLabels, setMuffledLabels] = useState<string[]>([]);
  const [allClear, setAllClear] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [playTime, setPlayTime] = useState(0);
  const [editing, setEditing] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const [fixState, setFixState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [fixResult, setFixResult] = useState<FixResult | null>(null);
  const [fixOptionIndex, setFixOptionIndex] = useState(0);
  const [fixError, setFixError] = useState("");
  const [fixedStep, setFixedStep] = useState<"idle" | "recording" | "working" | "result">("idle");
  const [fixedElapsed, setFixedElapsed] = useState(0);
  const [fixedWords, setFixedWords] = useState<Word[]>([]);
  const [fixedLostIndices, setFixedLostIndices] = useState<number[]>([]);
  const [fixedMuffledLabels, setFixedMuffledLabels] = useState<string[]>([]);
  const [fixedError, setFixedError] = useState("");
  const [fixedNote, setFixedNote] = useState("");
  const [playingKind, setPlayingKind] = useState<"main" | "fixed" | null>(null);

  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const originalRef = useRef<AudioBuffer | null>(null);
  const levelBufferRef = useRef<AudioBuffer | null>(null);
  const monoRef = useRef<Float32Array | null>(null);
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
  const fixedMonoRef = useRef<Float32Array | null>(null);
  const fixedFilteredRef = useRef<Float32Array | null>(null);
  const fixedOriginalRef = useRef<AudioBuffer | null>(null);
  const fixedLevelBufferRef = useRef<AudioBuffer | null>(null);
  const fixedSampleRateRef = useRef(0);

  const selected = TEST_SENTENCES.find((t) => t.id === testId) ?? TEST_SENTENCES[0];

  useEffect(() => {
    return () => {
      if (limitTimerRef.current) clearTimeout(limitTimerRef.current);
      if (tickRef.current) clearInterval(tickRef.current);
      if (fixedLimitTimerRef.current) clearTimeout(fixedLimitTimerRef.current);
      if (fixedTickRef.current) clearInterval(fixedTickRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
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
  ) {
    if (!buffer) return;
    stopPlayback();
    const ctx = ensureCtx();
    const token = ++playToken;
    try {
      if (ctx.state !== "running") await ctx.resume();
    } catch {
      // the Play button is the fallback if the browser still blocks sound
    }
    // A newer play or stop may have happened while the context resumed.
    if (playToken !== token) return;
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
    setFixedMuffledLabels([]);
    setFixedError("");
    setFixedNote("");
  }

  // Changing level, fixing a word or recording again clears the old
  // suggestion (and any recording of the new sentence).
  function clearFix() {
    fixTokenRef.current++;
    stopPlayback();
    setFixState("idle");
    setFixResult(null);
    setFixOptionIndex(0);
    setFixError("");
    clearFixedRecording();
  }

  function resetResult() {
    clearFix();
    setWords([]);
    setLevel(1);
    setLostIndices([]);
    setReturnedIndices([]);
    setMuffledLabels([]);
    setAllClear(false);
    setEditing(null);
    setEditText("");
    originalRef.current = null;
    levelBufferRef.current = null;
    monoRef.current = null;
    filteredRef.current = null;
    sampleRateRef.current = 0;
    englishRef.current = null;
  }

  async function startRecording() {
    setError("");
    setNote("");
    resetResult();
    // Create and unlock the AudioContext in this tap before any await, so
    // iPhone Safari allows the result to play afterwards.
    ensureCtx();
    // Start fetching the English word list now, while the teacher speaks,
    // so the sentence-start name check is ready when the result appears.
    void loadEnglishWords().catch(() => {});
    if (isLocal && fixture) {
      setStep("working");
      await runFixture();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { autoGainControl: true, channelCount: 1 },
      });
      streamRef.current = stream;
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
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setStep("ready");
      setError(friendlyMicError(err));
    }
  }

  function stopRecording() {
    clearTimers();
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }

  // Compute the chosen level's playback buffer from the cached recording
  // and 350 Hz-filtered copy, all in the browser: no ElevenLabs call. If
  // nothing is lost at the level, the buffer is the original untouched.
  function renderLevel(nextWords: Word[], lvl: LevelKey) {
    const mono = monoRef.current;
    const filtered = filteredRef.current;
    const sampleRate = sampleRateRef.current;
    const ctx = ctxRef.current;
    if (!mono || !filtered || !sampleRate || !ctx || !originalRef.current) return;
    const report = lostWordsAtLevel(nextWords, lvl, englishRef.current);
    setLostIndices(report.indices);
    if (report.lost.length === 0) {
      levelBufferRef.current = originalRef.current;
      setMuffledLabels([]);
      setAllClear(true);
      return;
    }
    const windows = muffleWindows(nextWords, report.indices, mono.length / sampleRate);
    const out = applyMuffle(mono, filtered, windows, sampleRate);
    const buffer = ctx.createBuffer(1, out.length, sampleRate);
    buffer.copyToChannel(out, 0);
    levelBufferRef.current = buffer;
    setMuffledLabels(
      report.lost.map(
        (l: { word: string; level: number | null }) =>
          `${l.word.replace(/[^A-Za-z']/g, "")} (${l.level === null ? "not in list" : LEVEL_NAMES[l.level - 1]})`,
      ),
    );
    setAllClear(false);
  }

  function selectLevel(next: LevelKey) {
    if (step !== "result" || next === level || words.length === 0) return;
    const prevLost = lostIndices;
    const newLost = lostWordsAtLevel(words, next, englishRef.current).indices;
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
      setStep("ready");
      return;
    }
    const original = ctx.createBuffer(1, mono.length, sampleRate);
    original.copyToChannel(mono, 0);
    originalRef.current = original;
    monoRef.current = mono;
    sampleRateRef.current = sampleRate;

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
        setStep("ready");
        return;
      }

      let res: Response;
      try {
        res = await fetch("/api/transcribe", {
          method: "POST",
          headers: { "Content-Type": "audio/wav" },
          body: wav,
        });
      } catch {
        setError(NO_INTERNET);
        setStep("ready");
        return;
      }
      let json: { text?: string; words?: Word[]; error?: string } = {};
      try {
        json = await res.json();
      } catch {
        json = {};
      }
      if (!res.ok) {
        if (res.status === 413 || res.status === 400) {
          setError(String(json.error ?? "").includes("15") ? TOO_LONG : UNREADABLE);
        } else {
          setError(SERVICE_FAILED);
        }
        setStep("ready");
        return;
      }
      nextWords = Array.isArray(json.words) ? json.words : [];
      if (!String(json.text ?? "").trim() || nextWords.length === 0) {
        setError(NO_SPEECH);
        setStep("ready");
        return;
      }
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
    clearFixedRecording();
    const token = ++fixTokenRef.current;
    setFixState("loading");
    setFixResult(null);
    setFixOptionIndex(0);
    setFixError("");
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
    try {
      const res = await fetch("/api/fix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // 7 s: the server returns the best version so far instead of
        // starting another round.
        body: JSON.stringify({ sentence, level, names, deadlineMs: 7000 }),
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
        setFixState("error");
        setFixError(
          typeof json.error === "string"
            ? json.error
            : "Fix it isn't working right now. Please try again in a moment.",
        );
        return;
      }
      setFixResult(json as FixResult);
      setFixOptionIndex(0);
      setFixState("done");
    } catch {
      if (token !== fixTokenRef.current) return;
      setFixState("error");
      setFixError(
        typeof navigator !== "undefined" && navigator.onLine === false
          ? NO_INTERNET
          : "Fix it took too long or isn't responding. Please try again in a moment.",
      );
    } finally {
      clearTimeout(timer);
    }
  }

  function renderFixed(nextWords: Word[], lvl: LevelKey) {
    const mono = fixedMonoRef.current;
    const filtered = fixedFilteredRef.current;
    const sampleRate = fixedSampleRateRef.current;
    const ctx = ctxRef.current;
    if (!mono || !filtered || !sampleRate || !ctx || !fixedOriginalRef.current) return;
    const report = lostWordsAtLevel(nextWords, lvl, englishRef.current);
    setFixedLostIndices(report.indices);
    if (report.lost.length === 0) {
      fixedLevelBufferRef.current = fixedOriginalRef.current;
      setFixedMuffledLabels([]);
      return;
    }
    const windows = muffleWindows(nextWords, report.indices, mono.length / sampleRate);
    const out = applyMuffle(mono, filtered, windows, sampleRate);
    const buffer = ctx.createBuffer(1, out.length, sampleRate);
    buffer.copyToChannel(out, 0);
    fixedLevelBufferRef.current = buffer;
    setFixedMuffledLabels(
      report.lost.map(
        (l: { word: string; level: number | null }) =>
          `${l.word.replace(/[^A-Za-z']/g, "")} (${l.level === null ? "not in list" : LEVEL_NAMES[l.level - 1]})`,
      ),
    );
  }

  async function startFixedRecording() {
    if (fixState !== "done") return;
    stopPlayback();
    clearFixedRecording();
    const token = fixedTokenRef.current;
    setFixedError("");
    setFixedNote("");
    ensureCtx();
    void loadEnglishWords().catch(() => {});
    if (isLocal && fixture) {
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
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { autoGainControl: true, channelCount: 1 },
      });
      if (token !== fixedTokenRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      fixedStreamRef.current = stream;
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
    } catch (err) {
      if (token !== fixedTokenRef.current) return;
      fixedStreamRef.current?.getTracks().forEach((t) => t.stop());
      fixedStreamRef.current = null;
      setFixedStep("idle");
      setFixedError(friendlyMicError(err));
    }
  }

  function stopFixedRecording() {
    stopFixedTimers();
    const recorder = fixedRecorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }

  async function finishFixedRecording(token: number) {
    stopFixedTimers();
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
        setFixedStep("idle");
        return;
      }
      let res: Response;
      try {
        res = await fetch("/api/transcribe", {
          method: "POST",
          headers: { "Content-Type": "audio/wav" },
          body: wav,
        });
      } catch {
        if (token !== fixedTokenRef.current) return;
        setFixedError(NO_INTERNET);
        setFixedStep("idle");
        return;
      }
      let json: { text?: string; words?: Word[]; error?: string } = {};
      try {
        json = await res.json();
      } catch {
        json = {};
      }
      if (token !== fixedTokenRef.current) return;
      if (!res.ok) {
        if (res.status === 413 || res.status === 400) {
          setFixedError(String(json.error ?? "").includes("15") ? TOO_LONG : UNREADABLE);
        } else {
          setFixedError(SERVICE_FAILED);
        }
        setFixedStep("idle");
        return;
      }
      nextWords = Array.isArray(json.words) ? json.words : [];
      if (!String(json.text ?? "").trim() || nextWords.length === 0) {
        setFixedError(NO_SPEECH);
        setFixedStep("idle");
        return;
      }
    }
    if (token !== fixedTokenRef.current) return;
    const original = ctx.createBuffer(1, mono.length, sampleRate);
    original.copyToChannel(mono, 0);
    fixedOriginalRef.current = original;
    fixedMonoRef.current = mono;
    fixedSampleRateRef.current = sampleRate;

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

  const stepText =
    step === "ready"
      ? "Ready. Tap Record and say one instruction."
      : step === "recording"
        ? `Recording… ${elapsed.toFixed(1)}s / ${MAX_SECONDS}s`
        : step === "working"
          ? "Working… turning your recording into text."
          : playing
            ? playingKind === "fixed"
              ? "Playing your new sentence…"
              : `Playing the ${levelLabel(level).toLowerCase()} version…`
            : "Done. Tap a word to correct it, then play.";

  return (
    <main>
      <h1>Half Heard</h1>
      <p>Say something you would tell your class.</p>

      {isLocal && (
        <div>
          <label htmlFor="test-sentence">Test sentence</label>
          <br />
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
            <small>({selected.note})</small>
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
        </div>
      )}

      <p className="step" aria-live="polite">
        {stepText}
      </p>
      {step === "recording" && (
        <p>
          <small>Up to {MAX_SECONDS} seconds. Keep it to one instruction.</small>
        </p>
      )}

      <button
        type="button"
        onClick={step === "recording" ? stopRecording : startRecording}
        disabled={step === "working"}
      >
        {step === "recording" ? "Stop" : step === "result" ? "Record again" : "Record"}
      </button>

      {note && <p>{note}</p>}
      {error && (
        <div className="message" role="alert">
          <p>{error}</p>
          <p>
            <a href="#saved-example">Try the saved example instead</a>
          </p>
        </div>
      )}

      {step === "result" && words.length > 0 && (
        <div>
          <div className="levels" role="group" aria-label="Learner level">
            {LEVEL_BUTTONS.map((b) => (
              <button
                key={b.key}
                type="button"
                className="level"
                aria-pressed={level === b.key}
                onClick={() => selectLevel(b.key)}
              >
                {b.label}
              </button>
            ))}
          </div>

          <p>Your words:</p>
          <div className="words">
            {words.map((w, i) => {
              const cls = ["word"];
              if (lostIndices.includes(i)) cls.push("lost");
              if (blurredNow.includes(i)) cls.push("blurred");
              if (speakingIndex === i) cls.push("speaking");
              if (returnedIndices.includes(i)) cls.push("returned");
              if (w.name) cls.push("name");
              return editing === i ? (
                <form
                  key={`edit-${i}`}
                  className="word-edit"
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveEdit();
                  }}
                >
                  <div className="word-edit-row">
                    <input
                      aria-label={`Correct word ${i + 1}`}
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          setEditing(null);
                          setEditText("");
                        }
                      }}
                      autoFocus
                    />
                    <button type="submit">Save</button>
                    <button type="button" onClick={markAsName}>
                      {w.name ? "Not a name" : "This is a name"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(null);
                        setEditText("");
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                  <p className="word-edit-hint">
                    <small>
                      Did we mishear you? Fix the text here. Your recording
                      stays the same.
                    </small>
                  </p>
                  <button
                    type="button"
                    className="small-button"
                    onClick={() => {
                      setEditing(null);
                      setEditText("");
                      void startRecording();
                    }}
                  >
                    Said it differently? Record again
                  </button>
                </form>
              ) : (
                <button
                  key={`${w.word}-${i}`}
                  type="button"
                  className={cls.join(" ")}
                  title={w.name ? "Name — never muffled" : undefined}
                  onClick={() => startEdit(i)}
                >
                  {w.word}
                </button>
              );
            })}
          </div>

          {muffledLabels.length > 0 && (
            <p>
              <small>
                Muffled at {levelLabel(level)}: {muffledLabels.join(", ")}
              </small>
            </p>
          )}
          {returnedIndices.length > 0 && (
            <p>
              <small>
                Back at this level:{" "}
                {returnedIndices.map((i) => words[i].word).join(", ")}
              </small>
            </p>
          )}
          {allClear && (
            <div>
              <p>Nice and clear! Nothing is muffled at this level.</p>
              {isLocal && (
                <>
                  <p>Try a harder one:</p>
                  <ul>
                    {TEST_SENTENCES.slice(0, 3).map((t) => (
                      <li key={t.id}>{t.sentence}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          <p>
            <button type="button" onClick={() => void playFromStart(originalRef.current)}>
              Play original
            </button>{" "}
            <button type="button" onClick={() => void playFromStart(levelBufferRef.current)}>
              Play {levelLabel(level).toLowerCase()} version
            </button>
          </p>

          {lostIndices.length > 0 && (
            <div className="fix-it">
              <p>
                <button
                  type="button"
                  onClick={() => void runFixIt()}
                  disabled={fixState === "loading"}
                >
                  {fixState === "done" ? "Fix it again" : "Fix it"}
                </button>
              </p>
              {fixState === "loading" && (
                <p className="step" aria-live="polite">
                  Finding simpler words… this can take a few seconds.
                </p>
              )}
              {fixState === "error" && (
                <div className="message" role="alert">
                  <p>{fixError}</p>
                  <p>
                    <small>
                      The rest of the page still works: you can still play your
                      recording and change levels.
                    </small>
                  </p>
                </div>
              )}
              {fixState === "done" && currentOption && (
                <div>
                  <p>
                    <strong>Your sentence:</strong>{" "}
                    {words.map((w) => w.word).join(" ")}
                  </p>
                  <p>
                    <strong>Simpler version:</strong> {currentOption.suggestion}
                  </p>
                  <p>
                    <small>
                      {lostIndices.length} hard{" "}
                      {lostIndices.length === 1 ? "word" : "words"} →{" "}
                      {currentOption.lost.length}{" "}
                      {currentOption.lost.length === 1 ? "word" : "words"} at{" "}
                      {levelLabel(level)}
                    </small>
                  </p>
                  {fixResult?.message && <p>{fixResult.message}</p>}
                  {onlyObjects && (
                    <p>Your sentence is already good. Just show these.</p>
                  )}
                  {currentOption.hints.length > 0 && (
                    <>
                      <p>Show or do:</p>
                      <ul>
                        {currentOption.hints.map((h, i) => (
                          <li key={`${h.word}-${i}`}>
                            <strong>{h.word}</strong>: {h.hint}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {currentOption.lost.length > 0 &&
                    currentOption.hints.length === 0 && (
                      <p>
                        <small>
                          Still hard at this level:{" "}
                          {currentOption.lost.map((l) => l.word).join(", ")}.
                        </small>
                      </p>
                    )}
                  {fixOptionIndex < (fixResult?.alternatives?.length ?? 0) && (
                    <p>
                      <button
                        type="button"
                        onClick={() => {
                          stopPlayback();
                          clearFixedRecording();
                          setFixOptionIndex((i) => i + 1);
                        }}
                      >
                        Another version
                      </button>
                    </p>
                  )}

                  <p>
                    <button
                      type="button"
                      onClick={
                        fixedStep === "recording"
                          ? stopFixedRecording
                          : () => void startFixedRecording()
                      }
                      disabled={fixedStep === "working"}
                    >
                      {fixedStep === "recording"
                        ? "Stop"
                        : fixedStep === "result"
                          ? "Record again"
                          : "Now say it yourself"}
                    </button>{" "}
                    {fixedStep === "recording" && (
                      <small>
                        Recording… {fixedElapsed.toFixed(1)}s / {MAX_SECONDS}s
                      </small>
                    )}
                  </p>
                  {fixedStep === "working" && (
                    <p className="step" aria-live="polite">
                      Working… turning your new sentence into text.
                    </p>
                  )}
                  {fixedNote && <p>{fixedNote}</p>}
                  {fixedError && (
                    <div className="message" role="alert">
                      <p>{fixedError}</p>
                    </div>
                  )}
                  {fixedStep === "result" && fixedWords.length > 0 && (
                    <div>
                      <p>What you said:</p>
                      <div className="words">
                        {fixedWords.map((w, i) => {
                          const cls = ["word", "fixed-word"];
                          if (fixedLostIndices.includes(i)) cls.push("lost");
                          if (fixedBlurredNow.includes(i)) cls.push("blurred");
                          return (
                            <span key={`${w.word}-${i}`} className={cls.join(" ")}>
                              {w.word}
                            </span>
                          );
                        })}
                      </div>
                      {fixedMuffledLabels.length > 0 ? (
                        <p>
                          <small>
                            Muffled at {levelLabel(level)}:{" "}
                            {fixedMuffledLabels.join(", ")}
                          </small>
                        </p>
                      ) : (
                        <p>
                          <small>Nothing is muffled at this level.</small>
                        </p>
                      )}
                      <p>
                        <small>
                          {compareText(
                            lostIndices.length,
                            fixedLostIndices.length,
                            allShown,
                          )}
                        </small>
                      </p>
                      <p>
                        <button
                          type="button"
                          onClick={() =>
                            void playFromStart(fixedLevelBufferRef.current, "fixed")
                          }
                        >
                          Play your new sentence
                        </button>
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <h2 id="saved-example">Saved example</h2>
      <p>
        &ldquo;Could you grab the scissors from the drawer and cut along the
        dotted line?&rdquo;
      </p>
      <p>Original</p>
      <audio controls playsInline preload="none" src="/saved-example/a-sentence-original.mp3" />
      <p>Beginner (muffled)</p>
      <audio controls playsInline preload="none" src="/saved-example/a-sentence-beginner.mp3" />

      <footer>
        <small>
          Word levels: CEFR-J Wordlist Version 1.5, compiled by Yukio Tono,
          Tokyo University of Foreign Studies. Free for research and
          commercial use with citation.
          <br />
          English word check: SCOWL (Spell Checker Oriented Word Lists),
          Copyright 2000&ndash;2018 Kevin Atkinson, used under its
          permissive licence.
        </small>
      </footer>
    </main>
  );
}
