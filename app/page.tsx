"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { encodeWav } from "../lib/wav.mjs";
import { M350_CUTOFF, M350_Q_DB } from "../lib/biquad.mjs";
import { applyMuffle, muffleWindows } from "../lib/muffle.mjs";
import { LEARNER_LEVELS, LEVEL_NAMES, lostWordsAtLevel } from "../lib/word-levels.mjs";
import { TEST_SENTENCES } from "../lib/test-sentences";

const MAX_SECONDS = 15;
const MIN_SECONDS = 0.8;

type Word = { word: string; start: number; end: number };
type Step = "ready" | "recording" | "working" | "result";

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
  const [step, setStep] = useState<Step>("ready");
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [words, setWords] = useState<Word[]>([]);
  const [lostIndices, setLostIndices] = useState<number[]>([]);
  const [muffled, setMuffled] = useState<string[]>([]);
  const [allClear, setAllClear] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [editText, setEditText] = useState("");

  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const originalRef = useRef<AudioBuffer | null>(null);
  const beginnerRef = useRef<AudioBuffer | null>(null);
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

  const selected = TEST_SENTENCES.find((t) => t.id === testId) ?? TEST_SENTENCES[0];

  useEffect(() => {
    return () => {
      if (limitTimerRef.current) clearTimeout(limitTimerRef.current);
      if (tickRef.current) clearInterval(tickRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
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

  async function playBuffer(buffer: AudioBuffer | null) {
    if (!buffer) return;
    const ctx = ensureCtx();
    try {
      if (ctx.state !== "running") await ctx.resume();
    } catch {
      // the Play button is the fallback if the browser still blocks sound
    }
    try {
      sourceRef.current?.stop();
    } catch {
      // previous playback already ended
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    sourceRef.current = src;
    src.start();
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

  function resetResult() {
    setWords([]);
    setLostIndices([]);
    setMuffled([]);
    setAllClear(false);
    setEditing(null);
    setEditText("");
    originalRef.current = null;
    beginnerRef.current = null;
    monoRef.current = null;
    filteredRef.current = null;
    sampleRateRef.current = 0;
  }

  async function startRecording() {
    setError("");
    setNote("");
    resetResult();
    // Create and unlock the AudioContext in this tap before any await, so
    // iPhone Safari allows the result to play afterwards.
    ensureCtx();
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

  function renderBeginner(
    nextWords: Word[],
    mono: Float32Array,
    filtered: Float32Array,
    sampleRate: number,
    ctx: AudioContext,
  ) {
    const report = lostWordsAtLevel(nextWords, LEARNER_LEVELS.beginner);
    setLostIndices(report.indices);
    if (report.lost.length === 0) {
      // Nothing lost: play the original untouched (BRIEF playback rule).
      beginnerRef.current = originalRef.current;
      setMuffled([]);
      setAllClear(true);
      return;
    }
    const windows = muffleWindows(nextWords, report.indices, mono.length / sampleRate);
    const out = applyMuffle(mono, filtered, windows, sampleRate);
    const beginner = ctx.createBuffer(1, out.length, sampleRate);
    beginner.copyToChannel(out, 0);
    beginnerRef.current = beginner;
    setMuffled(
      report.lost.map(
        (l: { word: string; level: number | null }) =>
          `${l.word.replace(/[^A-Za-z']/g, "")} (${l.level === null ? "not in list" : LEVEL_NAMES[l.level - 1]})`,
      ),
    );
    setAllClear(false);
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
      const nextWords: Word[] = Array.isArray(json.words) ? json.words : [];
      if (!String(json.text ?? "").trim() || nextWords.length === 0) {
        setError(NO_SPEECH);
        setStep("ready");
        return;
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

      // Beginner (A1) until the level buttons arrive in ticket 05.
      renderBeginner(nextWords, mono, filtered, sampleRate, ctx);
      setStep("result");
      if (lostWordsAtLevel(nextWords, LEARNER_LEVELS.beginner).lost.length > 0) {
        await playBuffer(beginnerRef.current);
      }
    } catch {
      setError(UNREADABLE);
      setStep("ready");
    }
  }

  function startEdit(index: number) {
    if (step !== "result") return;
    setEditing(index);
    setEditText(words[index].word);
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
    setWords(next);
    setEditing(null);
    setEditText("");
    const mono = monoRef.current;
    const filtered = filteredRef.current;
    const sampleRate = sampleRateRef.current;
    if (mono && filtered && sampleRate && ctxRef.current) {
      renderBeginner(next, mono, filtered, sampleRate, ctxRef.current);
    }
  }

  const stepText =
    step === "ready"
      ? "Ready. Tap Record and say one instruction."
      : step === "recording"
        ? `Recording… ${elapsed.toFixed(1)}s / ${MAX_SECONDS}s`
        : step === "working"
          ? "Working… turning your recording into text."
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
          <p>Your words:</p>
          <div className="words">
            {words.map((w, i) =>
              editing === i ? (
                <form
                  key={`edit-${i}`}
                  className="word-edit"
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveEdit();
                  }}
                >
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
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(null);
                      setEditText("");
                    }}
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <button
                  key={`${w.word}-${i}`}
                  type="button"
                  className={lostIndices.includes(i) ? "word lost" : "word"}
                  onClick={() => startEdit(i)}
                >
                  {w.word}
                </button>
              ),
            )}
          </div>

          {muffled.length > 0 && (
            <p>
              <small>Muffled (Beginner): {muffled.join(", ")}</small>
            </p>
          )}
          {allClear && (
            <div>
              <p>A beginner should catch every word. Nice and clear!</p>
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
            <button type="button" onClick={() => void playBuffer(originalRef.current)}>
              Play original
            </button>{" "}
            <button type="button" onClick={() => void playBuffer(beginnerRef.current)}>
              Play beginner (muffled)
            </button>
          </p>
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
        </small>
      </footer>
    </main>
  );
}
