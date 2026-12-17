// Speech to text: ElevenLabs Scribe `scribe_v3`, with word timestamps.
// This is the ONLY file that talks to the speech service, so it stays easy to
// swap: the open-weight reading is being checked with the organisers
// (16 Dec 2026). Groq `whisper-large-v3-turbo` is the fallback.
import { parseWav } from "../../../lib/wav.mjs";
import {
  checkDailyCap,
  checkElevenLabsCredits,
  checkVisitorLimit,
  visitorKey,
} from "../../../lib/limits.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 3 * 1024 * 1024;
const MAX_SECONDS = 15;

type ScribeWord = {
  text?: string;
  type?: string;
  start?: number | null;
  end?: number | null;
};

const SAVED_FALLBACK = "saved-examples";

function tooLarge() {
  return Response.json({ error: "Recording is over 3 MB" }, { status: 413 });
}

// Read the body with a hard cap, even when Content-Length is missing or wrong.
async function readBytesCapped(
  req: Request,
  max: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > max) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function POST(req: Request) {
  // 1. Size and format checks, before any counter or paid call.
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BYTES) return tooLarge();

  const body = await readBytesCapped(req, MAX_BYTES);
  if (body === null) return tooLarge();
  const bytes = body;

  if (bytes.length === 0) {
    return Response.json({ error: "Empty audio" }, { status: 400 });
  }

  let wav;
  try {
    wav = parseWav(bytes);
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Bad WAV" },
      { status: 400 },
    );
  }
  if (wav.channels !== 1) {
    return Response.json({ error: "Mono audio only" }, { status: 400 });
  }
  if (wav.duration > MAX_SECONDS) {
    return Response.json({ error: "Recording is over 15 seconds" }, { status: 400 });
  }

  // 2. Visitor limit (12 an hour per IP, shared across server copies).
  const visitor = visitorKey(req);
  const visitorCheck = await checkVisitorLimit({ route: "transcribe", visitor });
  if (!visitorCheck.allowed) {
    return Response.json(
      {
        error: "You've reached the limit for this hour. Please try a saved example.",
        code: "visitor_limit",
        fallback: SAVED_FALLBACK,
      },
      { status: 429 },
    );
  }

  // 3. Low-credit check (free ElevenLabs call). If the check fails, allow
  // the request and rely on the daily cap.
  const credits = await checkElevenLabsCredits();
  if (credits.low) {
    return Response.json(
      {
        error: "Live transcription is resting right now. Please try a saved example.",
        code: "credits_low",
        fallback: SAVED_FALLBACK,
      },
      { status: 503 },
    );
  }

  // 4. Daily site cap (60 a day). Rejected requests do not use up the cap.
  const daily = await checkDailyCap({ route: "transcribe" });
  if (!daily.allowed) {
    return Response.json(
      {
        error: "Live transcription is resting for today. Please try a saved example.",
        code: "daily_cap",
        fallback: SAVED_FALLBACK,
      },
      { status: 429 },
    );
  }

  // 5. Paid call.
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) {
    return Response.json({ error: "Transcription is not configured" }, { status: 500 });
  }

  const form = new FormData();
  form.append("file", new Blob([bytes], { type: "audio/wav" }), "recording.wav");
  form.append("model_id", "scribe_v3");
  form.append("language_code", "en");
  form.append("timestamps_granularity", "word");

  let scribeRes: Response;
  try {
    scribeRes = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
      method: "POST",
      headers: { "xi-api-key": key },
      body: form,
    });
  } catch {
    return Response.json(
      {
        error: "The speech-to-text service isn't responding right now. Please try a saved example.",
        code: "service_failed",
        fallback: SAVED_FALLBACK,
      },
      { status: 502 },
    );
  }

  if (!scribeRes.ok) {
    return Response.json(
      {
        error: "The speech-to-text service isn't responding right now. Please try a saved example.",
        code: scribeRes.status === 401 || scribeRes.status === 402 ? "credits_low" : "service_failed",
        fallback: SAVED_FALLBACK,
      },
      { status: 502 },
    );
  }

  const scribeJson = await scribeRes.json();
  const rawWords: { word: string; start: number; end: number }[] = (
    Array.isArray(scribeJson.words) ? scribeJson.words : []
  )
    .filter(
      (w: ScribeWord) =>
        w.type === "word" && w.start != null && w.end != null && w.text != null,
    )
    .map((w: ScribeWord) => ({
      word: String(w.text ?? ""),
      start: Number(w.start),
      end: Number(w.end),
    }));

  // Scribe's own word times, unsnapped; the browser widens lost words by
  // 30 ms each side, clamped to the neighbouring words (lib/muffle.mjs).
  // The recording and transcript stay in memory for this request only:
  // nothing is written to disk, stored, or logged.
  const words = rawWords;

  return Response.json({
    text: String(scribeJson.text ?? "").trim(),
    words,
    duration: wav.duration,
  });
}
