"use client";

import { useRef, useState } from "react";
import { encodeWav } from "../lib/wav.mjs";
import { M350_CUTOFF, M350_Q_DB } from "../lib/biquad.mjs";
import { applyMuffle, muffleWindows } from "../lib/muffle.mjs";
import { LEARNER_LEVELS, LEVEL_NAMES, lostWordsAtLevel } from "../lib/word-levels.mjs";
import { TEST_SENTENCES } from "../lib/test-sentences";

const MAX_SECONDS = 15;

type Word = { word: string; start: number; end: number };

export default function Home() {
  const [testId, setTestId] = useState(TEST_SENTENCES[0].id);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  const [agc, setAgc] = useState<string>("");
  const [muffled, setMuffled] = useState<string[]>([]);
  const [allClear, setAllClear] = useState(false);

  const ctxRef = useRef<AudioContext | null>(null);
  const originalRef = useRef<AudioBuffer | null>(null);
  const beginnerRef = useRef<AudioBuffer | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selected = TEST_SENTENCES.find((t) => t.id === testId) ?? TEST_SENTENCES[0];

  function getCtx() {
    if (!ctxRef.current) ctxRef.current = new AudioContext();
    return ctxRef.current;
  }

  function playBuffer(buffer: AudioBuffer | null) {
    if (!buffer) return;
    const ctx = getCtx();
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    src.start();
  }

  async function startRecording() {
    setStatus("");
    setText("");
    setMuffled([]);
    setAllClear(false);
    beginnerRef.current = null;
    originalRef.current = null;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { autoGainControl: true, channelCount: 1 },
      });
      streamRef.current = stream;
      const track = stream.getAudioTracks()[0];
      const settings = track.getSettings();
      setAgc(
        `requested on; browser reports ${settings.autoGainControl === true ? "on" : settings.autoGainControl === false ? "off" : "unknown"}`,
      );
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => void finishRecording();
      recorder.start();
      setRecording(true);
      timerRef.current = setTimeout(() => {
        if (recorder.state !== "inactive") recorder.stop();
      }, MAX_SECONDS * 1000);
    } catch {
      setStatus("Could not open the microphone.");
    }
  }

  function stopRecording() {
    if (timerRef.current) clearTimeout(timerRef.current);
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }

  async function finishRecording() {
    setRecording(false);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setBusy(true);
    try {
      const ctx = getCtx();
      const blob = new Blob(chunksRef.current, {
        type: recorderRef.current?.mimeType || "audio/webm",
      });
      const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
      const mono = new Float32Array(decoded.length);
      for (let c = 0; c < decoded.numberOfChannels; c++) {
        const data = decoded.getChannelData(c);
        for (let i = 0; i < mono.length; i++) mono[i] += data[i] / decoded.numberOfChannels;
      }
      const sampleRate = decoded.sampleRate;
      const original = ctx.createBuffer(1, mono.length, sampleRate);
      original.copyToChannel(mono, 0);
      originalRef.current = original;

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

      setStatus("Transcribing...");
      const res = await fetch("/api/transcribe", {
        method: "POST",
        headers: {
          "Content-Type": "audio/wav",
          "x-recording-name": selected.id,
        },
        body: wav,
      });
      const json = await res.json();
      if (!res.ok) {
        setStatus(json.error ?? "Transcription failed.");
        setBusy(false);
        return;
      }
      setText(json.text);
      const words: Word[] = json.words ?? [];

      // Beginner (A1) until the level buttons arrive in ticket 05.
      const report = lostWordsAtLevel(words, LEARNER_LEVELS.beginner);
      if (report.lost.length === 0) {
        // Nothing lost: play the original untouched (BRIEF playback rule),
        // and say so instead of playing a "muffled" version that sounds
        // the same.
        beginnerRef.current = original;
        setMuffled([]);
        setAllClear(true);
        setStatus("");
        setBusy(false);
        return;
      }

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

      const windows = muffleWindows(words, report.indices, mono.length / sampleRate);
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
      setStatus("");
      setBusy(false);
      playBuffer(beginner);
    } catch {
      setStatus("Could not process the recording.");
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>Half Heard</h1>
      <p>Say something you would tell your class.</p>

      <label htmlFor="test-sentence">Test sentence</label>
      <br />
      <select
        id="test-sentence"
        value={testId}
        onChange={(e) => setTestId(e.target.value)}
        disabled={recording || busy}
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

      <button type="button" onClick={recording ? stopRecording : startRecording} disabled={busy}>
        {recording ? "Stop" : "Record"}
      </button>

      {agc && (
        <p>
          <small>Auto gain control: {agc}</small>
        </p>
      )}
      {status && <p>{status}</p>}
      {text && <p>{text}</p>}
      {muffled.length > 0 && (
        <p>
          <small>Muffled (Beginner): {muffled.join(", ")}</small>
        </p>
      )}
      {allClear && (
        <div>
          <p>A beginner should catch every word. Nice and clear!</p>
          <p>Try a harder one:</p>
          <ul>
            {TEST_SENTENCES.slice(0, 3).map((t) => (
              <li key={t.id}>{t.sentence}</li>
            ))}
          </ul>
        </div>
      )}

      <p>
        <button type="button" onClick={() => playBuffer(originalRef.current)}>
          Play original
        </button>{" "}
        <button type="button" onClick={() => playBuffer(beginnerRef.current)}>
          Play beginner (muffled)
        </button>
      </p>

      <h2>Saved example</h2>
      <p>
        &ldquo;Could you grab the scissors from the drawer and cut along the
        dotted line?&rdquo;
      </p>
      <p>Original</p>
      <audio controls src="/saved-example/a-sentence-original.mp3" />
      <p>Beginner (muffled)</p>
      <audio controls src="/saved-example/a-sentence-beginner.mp3" />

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
