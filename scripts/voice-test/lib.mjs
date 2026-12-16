// Shared helpers for the ticket-00 voice test. Plain Node ESM, no dependencies.
// The API key is read from ../../.env.local and never printed.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const LOCAL = path.join(ROOT, '.voice-test');
const ENV_PATH = path.join(ROOT, '.env.local');

// Hard ticket limit: total credits spent by these scripts must stay below this.
export const CREDIT_LIMIT = 6000;
// Conservative estimate: 1 credit per character (eleven_flash_v2_5 is 0.5, others 1).
const CREDITS_PER_CHAR = 1;

export function apiKey() {
  const text = fs.readFileSync(ENV_PATH, 'utf8');
  const m = text.match(/^ELEVENLABS_API_KEY=(.*)$/m);
  if (!m) throw new Error('ELEVENLABS_API_KEY not found in .env.local');
  return m[1].trim().replace(/^["']|["']$/g, '');
}

export async function api(pathname, init = {}) {
  const method = init.method || 'GET';
  const res = await fetch(`https://api.elevenlabs.io/v1${pathname}`, {
    ...init,
    headers: { 'xi-api-key': apiKey(), ...(init.headers || {}) },
  });
  if (res.ok) return res;
  let body = '';
  try { body = await res.text(); } catch { /* ignore */ }
  if (res.status === 401 || res.status === 403) {
    throw new Error(
      `PERMISSION ERROR (${res.status}) on ${method} ${pathname}. ` +
      `Stopping and telling the user — not working around it. ` +
      `API said: ${body.slice(0, 300)}`
    );
  }
  throw new Error(`API error ${res.status} on ${method} ${pathname}: ${body.slice(0, 300)}`);
}

// --- models ---

export async function listModels() {
  const res = await api('/models');
  return await res.json();
}

// Throws (with a clear message) if any model id is missing or cannot do TTS.
export async function requireModels(ids) {
  const models = await listModels();
  const tts = models.filter((m) => m.can_do_text_to_speech).map((m) => m.model_id);
  const missing = ids.filter((id) => !tts.includes(id));
  if (missing.length) {
    throw new Error(
      `Model id(s) not available for text to speech on this key: ${missing.join(', ')}. ` +
      `Available TTS models: ${tts.join(', ')}`
    );
  }
  return tts;
}

// --- voices ---

export async function listVoices() {
  const res = await api('/voices');
  return (await res.json()).voices;
}

export async function deleteVoice(voiceId) {
  await api(`/voices/${voiceId}`, { method: 'DELETE' });
}

export async function cloneVoice(name, filePath) {
  const form = new FormData();
  form.append('name', name);
  const buf = fs.readFileSync(filePath);
  form.append('files', new Blob([buf], { type: 'audio/mpeg' }), path.basename(filePath));
  const res = await api('/voices/add', { method: 'POST', body: form });
  return (await res.json()).voice_id;
}

// --- text to speech with character timings ---

export async function speakWithTimestamps(voiceId, text, modelId) {
  const res = await api(
    `/text-to-speech/${voiceId}/with-timestamps?output_format=mp3_44100_128`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        model_id: modelId,
        voice_settings: { stability: 0.5, similarity_boost: 0.75, use_speaker_boost: true },
      }),
    }
  );
  return await res.json(); // { audio_base64, alignment, normalized_alignment }
}

export function alignmentOk(result) {
  const a = result.alignment || result.normalized_alignment;
  return !!(a && Array.isArray(a.characters) && a.characters.length > 0);
}

export function saveClip(result, outPath, alignmentPath) {
  fs.writeFileSync(outPath, Buffer.from(result.audio_base64, 'base64'));
  if (alignmentPath) {
    fs.writeFileSync(
      alignmentPath,
      JSON.stringify(
        { alignment: result.alignment ?? null, normalized_alignment: result.normalized_alignment ?? null },
        null,
        2
      )
    );
  }
}

// --- recordings ---

const RECORDING_EXTS = ['.m4a', '.mp3', '.wav', '.wma'];

// Find a recording by stem (e.g. 'a-sentence') in .voice-test/recordings/.
export function findRecording(stem) {
  const dir = path.join(LOCAL, 'recordings');
  if (!fs.existsSync(dir)) {
    throw new Error(`No recordings yet. Put your files in ${path.join(dir)} (see the ticket notes).`);
  }
  for (const ext of RECORDING_EXTS) {
    const p = path.join(dir, stem + ext);
    if (fs.existsSync(p)) return p;
  }
  throw new Error(
    `Recording "${stem}" not found in ${dir}. Expected one of: ` +
    RECORDING_EXTS.map((e) => stem + e).join(', ')
  );
}

// Windows Sound Recorder saves .m4a/.wma; ElevenLabs prefers MP3. Convert when needed.
export function ensureMp3(inputPath) {
  if (inputPath.endsWith('.mp3')) return inputPath;
  const outDir = path.join(LOCAL, 'recordings', 'converted');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, path.basename(inputPath, path.extname(inputPath)) + '.mp3');
  execFileSync('ffmpeg', ['-y', '-i', inputPath, '-b:a', '192k', outPath], { stdio: 'pipe' });
  return outPath;
}

// --- credit budget ---

export async function usage() {
  const res = await api('/user/subscription');
  const j = await res.json();
  return { used: j.character_count, limit: j.character_limit, tier: j.tier };
}

const STATE_PATH = path.join(LOCAL, 'state.json');

function readState() {
  if (fs.existsSync(STATE_PATH)) return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
  return { baseline: null };
}

function writeState(st) {
  fs.mkdirSync(LOCAL, { recursive: true });
  fs.writeFileSync(STATE_PATH, JSON.stringify(st, null, 2));
}

// Spent so far by these scripts, measured against the first run's balance.
export async function spentSoFar() {
  const u = await usage();
  const st = readState();
  if (st.baseline == null) {
    st.baseline = u.used;
    writeState(st);
  }
  return Math.max(0, u.used - st.baseline);
}

// Stop before any step whose projected total spend would pass the ticket limit.
export async function checkBudget(stepName, texts) {
  const chars = texts.reduce((n, t) => n + t.length, 0);
  const estimate = Math.ceil(chars * CREDITS_PER_CHAR);
  const spent = await spentSoFar();
  const projected = spent + estimate;
  console.log(`Credits: spent so far ${spent}, next step "${stepName}" ~${estimate}, projected ${projected} (limit ${CREDIT_LIMIT}).`);
  if (projected > CREDIT_LIMIT) {
    throw new Error(
      `STOP: "${stepName}" needs about ${estimate} credits and would push the total to ${projected}, past the ${CREDIT_LIMIT}-credit limit for this ticket. ${CREDIT_LIMIT - spent} credits left.`
    );
  }
}

export const estimateCredits = (texts) =>
  Math.ceil(texts.reduce((n, t) => n + t.length, 0) * CREDITS_PER_CHAR);
