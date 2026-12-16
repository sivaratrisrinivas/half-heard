// Speech to text: ElevenLabs Scribe `scribe_v3`, with word timestamps.
// This is the ONLY file that talks to the speech service, so it stays easy to
// swap: the open-weight reading is being checked with the organisers
// (16 Dec 2026). Groq `whisper-large-v3-turbo` is the fallback.
import { parseWav } from "../../../lib/wav.mjs";
import { saveLocally } from "../../../lib/local-save.mjs";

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

export async function POST(req: Request) {
  const body = await req.arrayBuffer();
  const bytes = new Uint8Array(body);

  if (bytes.length === 0) {
    return Response.json({ error: "Empty audio" }, { status: 400 });
  }
  if (bytes.length > MAX_BYTES) {
    return Response.json({ error: "Recording is over 3 MB" }, { status: 413 });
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

  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) {
    return Response.json({ error: "Transcription is not configured" }, { status: 500 });
  }

  const form = new FormData();
  form.append("file", new Blob([bytes], { type: "audio/wav" }), "recording.wav");
  form.append("model_id", "scribe_v3");
  form.append("language_code", "en");
  form.append("timestamps_granularity", "word");

  const scribeRes = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
    method: "POST",
    headers: { "xi-api-key": key },
    body: form,
  });

  if (!scribeRes.ok) {
    return Response.json(
      { error: `Transcription service error (${scribeRes.status})` },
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
  const words = rawWords;

  const name = req.headers.get("x-recording-name") ?? "recording";
  saveLocally({
    vercel: process.env.VERCEL,
    dir: process.env.LOCAL_SAVE_DIR,
    name,
    wav: bytes,
    speechJson: scribeJson,
  });

  return Response.json({
    text: String(scribeJson.text ?? "").trim(),
    words,
    duration: wav.duration,
  });
}
