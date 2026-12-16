import { parseWav } from "../../../lib/wav.mjs";
import { frameRms, snapWords } from "../../../lib/muffle.mjs";
import { saveLocally } from "../../../lib/local-save.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 3 * 1024 * 1024;
const MAX_SECONDS = 15;

type GroqWord = { word: string; start: number; end: number };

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

  const key = process.env.GROQ_API_KEY;
  if (!key) {
    return Response.json({ error: "Transcription is not configured" }, { status: 500 });
  }

  const form = new FormData();
  form.append("file", new Blob([bytes], { type: "audio/wav" }), "recording.wav");
  form.append("model", "whisper-large-v3-turbo");
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");
  form.append("language", "en");

  const groqRes = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: form,
  });

  if (!groqRes.ok) {
    return Response.json(
      { error: `Transcription service error (${groqRes.status})` },
      { status: 502 },
    );
  }

  const groqJson = await groqRes.json();
  const rawWords: GroqWord[] = Array.isArray(groqJson.words)
    ? groqJson.words.map((w: GroqWord) => ({
        word: String(w.word ?? ""),
        start: Number(w.start),
        end: Number(w.end),
      }))
    : [];

  const frames = frameRms(wav.samples, wav.sampleRate, 0.01);
  const words = snapWords(rawWords, frames, 0.01, wav.duration);

  const name = req.headers.get("x-recording-name") ?? "recording";
  saveLocally({
    vercel: process.env.VERCEL,
    dir: process.env.LOCAL_SAVE_DIR,
    name,
    wav: bytes,
    groqJson,
  });

  return Response.json({
    text: String(groqJson.text ?? "").trim(),
    words,
    duration: wav.duration,
  });
}
