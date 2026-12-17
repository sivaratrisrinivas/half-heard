// Proves the transcribe API stores nothing on the server:
// 1. Static: no fs/write/database/logging calls anywhere under app/api.
// 2. Runtime: calls POST with a mocked Scribe response, with VERCEL unset and
//    LOCAL_SAVE_DIR set, and checks no files appeared and nothing was logged.
// Usage: node scripts/test-no-storage.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { encodeWav } from "../lib/wav.mjs";

const root = process.cwd();
const apiDir = path.join(root, "app", "api");

// 1. Static source check.
const forbidden = [
  ["node:fs", /\bnode:fs\b/],
  ["fs import", /from\s+["']fs["']/],
  ["writeFile", /\bwriteFile(Sync)?\b/],
  ["appendFile", /\bappendFile(Sync)?\b/],
  ["createWriteStream", /\bcreateWriteStream\b/],
  ["console", /\bconsole\.(log|error|warn|info|debug)\b/],
  ["local-save", /local-save|saveLocally|LOCAL_SAVE_DIR/],
  ["database", /\b(sqlite|prisma|mongoose|mongodb|postgres|redis|kv)\b/i],
];

function listFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else out.push(full);
  }
  return out;
}

const apiFiles = listFiles(apiDir);
for (const file of apiFiles) {
  const src = fs.readFileSync(file, "utf8");
  for (const [label, re] of forbidden) {
    if (re.test(src)) {
      console.error(`FAIL: ${path.relative(root, file)} matches forbidden ${label}`);
      process.exit(1);
    }
  }
}
console.log(`Static check passed: ${apiFiles.length} API files have no fs, write, database or console calls.`);

// 2. Runtime check with mocked Scribe.
function snapshot(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === ".next" || entry.name === ".git") continue;
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else out.push(path.relative(dir, full));
    }
  };
  walk(dir);
  return out.sort();
}

const before = snapshot(root);
const tmpBefore = fs.readdirSync(os.tmpdir()).sort();

process.env.ELEVENLABS_API_KEY = "test-key";
delete process.env.VERCEL;
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;
process.env.LOCAL_SAVE_DIR = ".voice-test/should-not-be-written";

const realFetch = globalThis.fetch;
const calls = [];
globalThis.fetch = async (url, init) => {
  calls.push({ url: String(url), method: init?.method, body: init?.body });
  if (String(url).endsWith("/v1/user/subscription")) {
    return new Response(
      JSON.stringify({ character_limit: 40000, character_count: 1000 }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }
  return new Response(
    JSON.stringify({
      text: "Take the scissors.",
      words: [
        { text: "Take", type: "word", start: 0, end: 0.2 },
        { text: "the", type: "word", start: 0.2, end: 0.35 },
        { text: "scissors.", type: "word", start: 0.35, end: 0.9 },
      ],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
};

const logged = [];
const realLog = console.log;
const realError = console.error;
const realWarn = console.warn;
const realInfo = console.info;
const realDebug = console.debug;
for (const key of ["log", "error", "warn", "info", "debug"]) {
  console[key] = (...args) => logged.push({ key, args });
}

let responseText = "";
try {
  const { POST } = await import("../app/api/transcribe/route.ts");
  const samples = new Float32Array(16000);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.sin(i / 20) * 0.1;
  const wav = encodeWav(samples, 16000);
  const req = new Request("http://localhost/api/transcribe", {
    method: "POST",
    headers: { "Content-Type": "audio/wav" },
    body: wav,
  });
  const res = await POST(req);
  responseText = await res.text();
  if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}: ${responseText}`);
} finally {
  globalThis.fetch = realFetch;
  console.log = realLog;
  console.error = realError;
  console.warn = realWarn;
  console.info = realInfo;
  console.debug = realDebug;
}

const after = snapshot(root);
const tmpAfter = fs.readdirSync(os.tmpdir()).sort();
const newFiles = after.filter((f) => !before.includes(f));
const newTmp = tmpAfter.filter((f) => !tmpBefore.includes(f));

const failures = [];
if (calls.length !== 2) failures.push(`expected 2 external calls, got ${calls.length}`);
else {
  if (!calls[0].url.startsWith("https://api.elevenlabs.io/")) failures.push(`unexpected call: ${calls[0].url}`);
  if (!calls[1].url.endsWith("/v1/speech-to-text")) failures.push(`unexpected call: ${calls[1].url}`);
}
if (logged.length) failures.push(`server logged ${logged.length} console message(s)`);
if (newFiles.length) failures.push(`new project files: ${newFiles.join(", ")}`);
if (newTmp.length) failures.push(`new temp entries: ${newTmp.join(", ")}`);
const json = JSON.parse(responseText);
if (json.text !== "Take the scissors.") failures.push("unexpected transcript response");
if (!Array.isArray(json.words) || json.words.length !== 3) failures.push("unexpected words response");

if (failures.length) {
  for (const f of failures) console.error(`FAIL: ${f}`);
  process.exit(1);
}
console.log("Runtime check passed: POST transcribed in memory, called only ElevenLabs (credit check + speech-to-text), wrote 0 files, logged 0 messages (VERCEL unset, LOCAL_SAVE_DIR set).");
console.log("PASS");
