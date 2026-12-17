// Mocked tests for ticket 08 credit protection. No ElevenLabs, Fireworks or
// real Redis calls are made: fetch is intercepted for all three.
import { encodeWav } from "../lib/wav.mjs";
import { resetMemoryLimits, visitorKey, envPrefix } from "../lib/limits.mjs";
import {
  canStartBeforeSession,
  countBeforeSuccess,
  readLiveSessions,
  resetLiveSessions,
} from "../lib/sessions.mjs";

// ---------- mock Redis ----------
const store = new Map();
let redisDown = false;
let redisEvals = 0;
const expiries = [];

function redisReset() {
  store.clear();
  expiries.length = 0;
  redisEvals = 0;
  redisDown = false;
}

function handleRedis(body) {
  const [cmd, ...args] = body;
  if (cmd === "EVAL") {
    redisEvals++;
    const script = args[0];
    const key = args[2];
    if (script.includes("ZREMRANGEBYSCORE")) {
      const now = Number(args[3]);
      const window = Number(args[4]);
      const limit = Number(args[5]);
      const member = args[6];
      const entries = store.get(key) || new Map();
      for (const [m, score] of entries) if (score <= now - window) entries.delete(m);
      if (entries.size >= limit) {
        let oldest = Infinity;
        for (const score of entries.values()) oldest = Math.min(oldest, score);
        store.set(key, entries);
        return [0, entries.size, Math.max(0, oldest + window - now)];
      }
      entries.set(member, now);
      store.set(key, entries);
      expiries.push({ key, kind: "pexpire", ms: window });
      return [1, entries.size, 0];
    }
    if (script.includes("INCR")) {
      const cap = Number(args[3]);
      const ttl = Number(args[4]);
      let c = Number(store.get(key) || 0);
      if (c >= cap) return [0, c];
      c += 1;
      store.set(key, c);
      if (c === 1) expiries.push({ key, kind: "expire", s: ttl });
      return [1, c];
    }
    throw new Error("unknown script");
  }
  if (cmd === "PING") return "PONG";
  if (cmd === "GET") return store.has(args[0]) ? store.get(args[0]) : null;
  if (cmd === "SET") {
    store.set(args[0], args[1]);
    if (args[2] === "PX") expiries.push({ key: args[0], kind: "px", ms: Number(args[3]) });
    return "OK";
  }
  throw new Error("unknown redis command " + cmd);
}

// ---------- mock upstream services ----------
let scribeCalls = 0;
let fireworksCalls = 0;
let creditsRemaining = 50000;
let creditsStatus = 200;
let scribeStatus = 200;
let fireworksStatus = 200;

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input.url;
  if (url.startsWith("http://mock-redis.local")) {
    if (redisDown) throw new Error("redis down");
    const body = JSON.parse(init.body);
    return Response.json({ result: handleRedis(body) });
  }
  if (url === "https://api.elevenlabs.io/v1/user/subscription") {
    if (creditsStatus !== 200) return new Response("no", { status: creditsStatus });
    return Response.json({
      character_limit: 40000,
      character_count: 40000 - creditsRemaining,
    });
  }
  if (url === "https://api.elevenlabs.io/v1/speech-to-text") {
    scribeCalls++;
    if (scribeStatus !== 200) return new Response("err", { status: scribeStatus });
    return Response.json({
      text: "Take the scissors.",
      words: [
        { text: "Take", type: "word", start: 0, end: 0.3 },
        { text: "the", type: "word", start: 0.3, end: 0.5 },
        { text: "scissors", type: "word", start: 0.5, end: 0.9 },
      ],
    });
  }
  if (url.startsWith("https://api.fireworks.ai/")) {
    fireworksCalls++;
    if (fireworksStatus !== 200) return new Response("err", { status: fireworksStatus });
    const reqBody = JSON.parse(init.body);
    const system = reqBody.messages?.[0]?.content ?? "";
    let content;
    if (system.includes("Pick the single best version")) content = JSON.stringify({ pick: 1 });
    else if (system.includes("write a short hint")) content = JSON.stringify({ hints: [] });
    else content = JSON.stringify({ versions: [{ sentence: "Take it.", hints: [] }] });
    return Response.json({
      model: "mock-model",
      choices: [{ message: { content } }],
    });
  }
  return realFetch(input, init);
};

// ---------- env ----------
process.env.KV_REST_API_URL = "http://mock-redis.local";
process.env.KV_REST_API_TOKEN = "mock-token";
process.env.VISITOR_HASH_SECRET = "test-secret";
process.env.VERCEL_ENV = "test";
process.env.ELEVENLABS_API_KEY = "mock-elevenlabs";
process.env.FIREWORKS_API_KEY = "mock-fireworks";
delete process.env.TRANSCRIBE_HOURLY;
delete process.env.FIX_HOURLY;
delete process.env.TRANSCRIBE_DAILY;
delete process.env.FIX_DAILY;
delete process.env.CREDIT_FLOOR;

const { POST: transcribePOST } = await import("../app/api/transcribe/route.ts");
const { POST: fixPOST } = await import("../app/api/fix/route.ts");
const { GET: healthGET } = await import("../app/api/health/route.ts");

const wav = encodeWav(new Float32Array(1600), 16000);
const longWav = encodeWav(new Float32Array(16000 * 16), 16000);
const jsonHeaders = (ip) => ({
  "content-type": "application/json",
  "x-vercel-forwarded-for": ip,
});
const wavHeaders = (ip) => ({
  "content-type": "audio/wav",
  "x-vercel-forwarded-for": ip,
});
const transcribeReq = (ip, body = wav) =>
  new Request("http://test/api/transcribe", {
    method: "POST",
    headers: wavHeaders(ip),
    body,
  });
const fixReq = (ip, payload = { sentence: "Grab the scissors.", level: 1 }) =>
  new Request("http://test/api/fix", {
    method: "POST",
    headers: jsonHeaders(ip),
    body: JSON.stringify(payload),
  });

let passed = 0;
let failed = 0;
function check(name, cond, extra = "") {
  if (cond) {
    passed++;
    console.log(`ok - ${name}`);
  } else {
    failed++;
    console.log(`FAIL - ${name} ${extra}`);
  }
}
function fresh() {
  redisReset();
  resetMemoryLimits();
  scribeCalls = 0;
  fireworksCalls = 0;
  creditsRemaining = 50000;
  creditsStatus = 200;
  scribeStatus = 200;
  fireworksStatus = 200;
  delete process.env.TRANSCRIBE_HOURLY;
  delete process.env.FIX_HOURLY;
  delete process.env.TRANSCRIBE_DAILY;
  delete process.env.FIX_DAILY;
  delete process.env.CREDIT_FLOOR;
}

// ---------- 1. size and format checks happen before any counter ----------
fresh();
{
  const tooBig = new Request("http://test/api/transcribe", {
    method: "POST",
    headers: { ...wavHeaders("10.0.0.1"), "content-length": String(4 * 1024 * 1024) },
    body: new Uint8Array(10),
  });
  const r1 = await transcribePOST(tooBig);
  const r2 = await transcribePOST(transcribeReq("10.0.0.1", new Uint8Array([1, 2, 3])));
  const r3 = await transcribePOST(transcribeReq("10.0.0.1", longWav));
  check("transcribe: content-length > 3MB is 413", r1.status === 413);
  check("transcribe: bad WAV is 400", r2.status === 400);
  check("transcribe: over 15 s is 400", r3.status === 400);
  check("transcribe: rejected formats use no counters", redisEvals === 0);
  check("transcribe: rejected formats make no paid call", scribeCalls === 0);

  const badJson = new Request("http://test/api/fix", {
    method: "POST",
    headers: jsonHeaders("10.0.0.1"),
    body: "not json",
  });
  const r4 = await fixPOST(badJson);
  const r5 = await fixPOST(fixReq("10.0.0.1", { sentence: "", level: 1 }));
  const r6 = await fixPOST(fixReq("10.0.0.1", { sentence: "Hello", level: 9 }));
  const bigBody = new Request("http://test/api/fix", {
    method: "POST",
    headers: { ...jsonHeaders("10.0.0.1"), "content-length": String(9000) },
    body: "x",
  });
  const r7 = await fixPOST(bigBody);
  check("fix: bad JSON is 400", r4.status === 400);
  check("fix: empty sentence is 400", r5.status === 400);
  check("fix: bad level is 400", r6.status === 400);
  check("fix: body over 8KB is 413", r7.status === 413);
  check("fix: rejected formats use no counters", redisEvals === 0);
  check("fix: rejected formats make no paid call", fireworksCalls === 0);
}

// ---------- 2. visitor limit: 12 transcriptions an hour ----------
fresh();
{
  let allowed = 0;
  let last = null;
  for (let i = 0; i < 13; i++) {
    const r = await transcribePOST(transcribeReq("10.0.0.2"));
    if (r.status === 200) allowed++;
    if (i === 12) last = await r.json();
  }
  check("transcribe visitor limit: 12 allowed out of 13", allowed === 12, `got ${allowed}`);
  check("transcribe visitor limit: 13th is 429 visitor_limit", last?.code === "visitor_limit");
  check("transcribe visitor limit: fallback is saved examples", last?.fallback === "saved-examples");
  check("transcribe visitor limit: only 12 paid calls", scribeCalls === 12, `got ${scribeCalls}`);
  const day = new Date().toISOString().slice(0, 10);
  check(
    "transcribe visitor limit: denied request does not use daily cap",
    store.get(`test:daily:transcribe:${day}`) === 12,
    `daily=${store.get(`test:daily:transcribe:${day}`)}`,
  );
  check(
    "transcribe visitor key has an expiry",
    expiries.some((e) => e.key.startsWith("test:rl:transcribe:") && e.kind === "pexpire"),
  );
}

// ---------- 3. visitor limit: 16 Fix it requests an hour ----------
fresh();
{
  let allowed = 0;
  let last = null;
  for (let i = 0; i < 17; i++) {
    const r = await fixPOST(fixReq("10.0.0.3"));
    if (r.status === 200) allowed++;
    if (i === 16) last = await r.json();
  }
  check("fix visitor limit: 16 allowed out of 17", allowed === 16, `got ${allowed}`);
  check("fix visitor limit: 17th is 429 visitor_limit", last?.code === "visitor_limit");
  check("fix visitor limit: 17th not sent to Fireworks", fireworksCalls === 32, `calls=${fireworksCalls}`);
  const day = new Date().toISOString().slice(0, 10);
  check(
    "fix visitor limit: denied request does not use daily cap",
    store.get(`test:daily:fix:${day}`) === 16,
  );
}

// ---------- 4. daily site caps ----------
fresh();
process.env.TRANSCRIBE_DAILY = "2";
{
  const r1 = await transcribePOST(transcribeReq("10.0.0.4"));
  const r2 = await transcribePOST(transcribeReq("10.0.0.5"));
  const r3 = await transcribePOST(transcribeReq("10.0.0.6"));
  const j3 = await r3.json();
  const day = new Date().toISOString().slice(0, 10);
  check("transcribe daily cap: 2 allowed", r1.status === 200 && r2.status === 200);
  check("transcribe daily cap: 3rd is daily_cap", r3.status === 429 && j3.code === "daily_cap");
  check("transcribe daily cap: rejected request does not increase counter", store.get(`test:daily:transcribe:${day}`) === 2);
  check("transcribe daily cap: only 2 paid calls", scribeCalls === 2);
  check(
    "daily key has an expiry",
    expiries.some((e) => e.key.startsWith("test:daily:transcribe:") && e.kind === "expire" && e.s === 172800),
  );
}
fresh();
process.env.FIX_DAILY = "2";
{
  const r1 = await fixPOST(fixReq("10.0.0.4"));
  const r2 = await fixPOST(fixReq("10.0.0.5"));
  const r3 = await fixPOST(fixReq("10.0.0.6"));
  const j3 = await r3.json();
  const day = new Date().toISOString().slice(0, 10);
  check("fix daily cap: 2 allowed", r1.status === 200 && r2.status === 200);
  check("fix daily cap: 3rd is daily_cap", r3.status === 429 && j3.code === "daily_cap");
  check("fix daily cap: rejected request does not increase counter", store.get(`test:daily:fix:${day}`) === 2);
  check("fix daily cap: only 2 paid requests", fireworksCalls === 4, `calls=${fireworksCalls}`);
}

// ---------- 5. order: visitor limit before low-credit check, low credits before daily cap ----------
fresh();
creditsRemaining = 100;
{
  let codes = [];
  for (let i = 0; i < 13; i++) {
    const r = await transcribePOST(transcribeReq("10.0.0.7"));
    const j = await r.json();
    codes.push(r.status === 200 ? "ok" : j.code);
  }
  check("order: visitor limit comes before low-credit check", codes[0] === "credits_low" && codes[11] === "credits_low" && codes[12] === "visitor_limit", codes.join(","));
  check("low credits: no paid call", scribeCalls === 0);
  const day = new Date().toISOString().slice(0, 10);
  check("low credits: daily cap not used", !store.has(`test:daily:transcribe:${day}`));
}
fresh();
creditsRemaining = 100;
process.env.TRANSCRIBE_DAILY = "1";
{
  const day = new Date().toISOString().slice(0, 10);
  store.set(`test:daily:transcribe:${day}`, 1);
  const r = await transcribePOST(transcribeReq("10.0.0.8"));
  const j = await r.json();
  check("order: low-credit check comes before daily cap", r.status === 503 && j.code === "credits_low");
  check("order: daily cap unchanged after low-credit rejection", store.get(`test:daily:transcribe:${day}`) === 1);
}

// ---------- 6. 20 requests at once against a limit of 12 ----------
fresh();
{
  const responses = await Promise.all(
    Array.from({ length: 20 }, () => transcribePOST(transcribeReq("10.0.0.9"))),
  );
  const ok = responses.filter((r) => r.status === 200).length;
  const limited = responses.filter((r) => r.status === 429).length;
  check("20 at once: exactly 12 allowed", ok === 12, `ok=${ok}`);
  check("20 at once: exactly 8 limited", limited === 8, `limited=${limited}`);
  check("20 at once: exactly 12 paid calls", scribeCalls === 12, `calls=${scribeCalls}`);
}

// ---------- 7. Redis down: in-memory fallback still enforces the limit ----------
fresh();
redisDown = true;
{
  let allowed = 0;
  let lastCode = "";
  for (let i = 0; i < 13; i++) {
    const r = await transcribePOST(transcribeReq("10.0.0.10"));
    if (r.status === 200) allowed++;
    else lastCode = (await r.json()).code;
  }
  check("Redis down: limit still enforced per server copy", allowed === 12 && lastCode === "visitor_limit", `allowed=${allowed} code=${lastCode}`);
  check("Redis down: paid calls only for allowed", scribeCalls === 12);
}

// ---------- 8. credit check failure allows the request ----------
fresh();
creditsStatus = 500;
{
  const r = await transcribePOST(transcribeReq("10.0.0.11"));
  check("credit check fails: request allowed", r.status === 200);
  check("credit check fails: paid call made", scribeCalls === 1);
}
fresh();
creditsStatus = 500;
redisDown = true;
{
  const r = await transcribePOST(transcribeReq("10.0.0.12"));
  check("credit check and Redis both fail: request allowed", r.status === 200);
}

// ---------- 9. low credits show saved examples ----------
fresh();
creditsRemaining = 499;
{
  const r = await transcribePOST(transcribeReq("10.0.0.13"));
  const j = await r.json();
  check("low credits: 503 credits_low", r.status === 503 && j.code === "credits_low");
  check("low credits: fallback is saved examples", j.fallback === "saved-examples");
  check("low credits: no paid call", scribeCalls === 0);
}

// ---------- 10. Fix it down keeps a friendly response ----------
fresh();
fireworksStatus = 500;
{
  const r = await fixPOST(fixReq("10.0.0.14"));
  const j = await r.json();
  check("Fix it down: 502", r.status === 502);
  check(
    "Fix it down: friendly message",
    j.error === "Suggestions are resting. Try your own simpler sentence.",
    JSON.stringify(j),
  );
  check("Fix it down: fallback is own sentence", j.fallback === "own-sentence");
}
fresh();
scribeStatus = 500;
{
  const r = await transcribePOST(transcribeReq("10.0.0.15"));
  const j = await r.json();
  check("transcribe service down: 502 with saved-example fallback", r.status === 502 && j.fallback === "saved-examples");
}

// ---------- 10b. FIX_DAILY=0 means zero ----------
fresh();
process.env.FIX_DAILY = "0";
{
  const r = await fixPOST(fixReq("10.0.0.16"));
  const j = await r.json();
  const day = new Date().toISOString().slice(0, 10);
  check("FIX_DAILY=0: first request is daily_cap", r.status === 429 && j.code === "daily_cap", JSON.stringify(j));
  check("FIX_DAILY=0: no Fireworks call", fireworksCalls === 0);
  check("FIX_DAILY=0: daily counter not increased", !store.has(`test:daily:fix:${day}`));
}

// ---------- 10c. missing secret or KV settings: memory limits still work ----------
fresh();
delete process.env.VISITOR_HASH_SECRET;
{
  let allowed = 0;
  let lastCode = "";
  for (let i = 0; i < 13; i++) {
    const r = await transcribePOST(transcribeReq("10.0.0.17"));
    if (r.status === 200) allowed++;
    else lastCode = (await r.json()).code;
  }
  check("missing secret: site still works with memory limits", allowed === 12 && lastCode === "visitor_limit", `allowed=${allowed} code=${lastCode}`);
  check("missing secret: Redis not used", redisEvals === 0, `evals=${redisEvals}`);
}
process.env.VISITOR_HASH_SECRET = "test-secret";
fresh();
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;
{
  let allowed = 0;
  let lastCode = "";
  for (let i = 0; i < 13; i++) {
    const r = await transcribePOST(transcribeReq("10.0.0.18"));
    if (r.status === 200) allowed++;
    else lastCode = (await r.json()).code;
  }
  check("missing KV settings: site still works with memory limits", allowed === 12 && lastCode === "visitor_limit", `allowed=${allowed} code=${lastCode}`);
}
process.env.KV_REST_API_URL = "http://mock-redis.local";
process.env.KV_REST_API_TOKEN = "mock-token";

// ---------- 10d. /api/health limits flag ----------
fresh();
{
  const r = await healthGET();
  const j = await r.json();
  check("health: limits true when secret and Redis answer", j.limits === true);
  check("health: only the three booleans, no details", Object.keys(j).sort().join(",") === "elevenlabs,fireworks,limits");
  delete process.env.VISITOR_HASH_SECRET;
  const j2 = await (await healthGET()).json();
  check("health: limits false when secret missing", j2.limits === false);
  process.env.VISITOR_HASH_SECRET = "test-secret";
  redisDown = true;
  const j3 = await (await healthGET()).json();
  check("health: limits false when Redis is down", j3.limits === false);
}

// ---------- 11. visitor code: HMAC of IP only, with the secret ----------
{
  const mkReq = (headers) => new Request("http://test/", { headers });
  const a = visitorKey(mkReq({ "x-vercel-forwarded-for": "1.2.3.4", "user-agent": "A" }));
  const b = visitorKey(mkReq({ "x-vercel-forwarded-for": "1.2.3.4", "user-agent": "B" }));
  const c = visitorKey(mkReq({ "x-vercel-forwarded-for": "1.2.3.5", "user-agent": "A" }));
  check("visitor code ignores user agent", a === b);
  check("visitor code differs by IP", a !== c);
  const oldSecret = process.env.VISITOR_HASH_SECRET;
  process.env.VISITOR_HASH_SECRET = "other-secret";
  const d = visitorKey(mkReq({ "x-vercel-forwarded-for": "1.2.3.4" }));
  process.env.VISITOR_HASH_SECRET = oldSecret;
  check("visitor code depends on the secret", a !== d);
  const plain = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("1.2.3.4"));
  const plainHex = [...new Uint8Array(plain)].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 32);
  check("visitor code is not a plain hash of the IP", a !== plainHex);
  const noSecret = visitorKey(mkReq({ "x-vercel-forwarded-for": "1.2.3.4" }), {});
  const emptyKey = (await import("node:crypto"))
    .createHmac("sha256", "")
    .update("1.2.3.4")
    .digest("hex")
    .slice(0, 32);
  check("missing secret: never uses a built-in default (empty key)", noSecret !== emptyKey);
  check("environment prefix: production and local differ", envPrefix({ VERCEL_ENV: "production" }) !== envPrefix({}));
}

// ---------- 12. full journey: first recording redone twice ----------
{
  const data = new Map();
  const storage = {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
  let journeyCounted = false;
  // First two attempts are silence/errors: no success, no count.
  check("journey: first attempt error leaves count at 0", readLiveSessions(storage) === 0);
  // Success, then redo the same "before" step twice.
  let r = countBeforeSuccess({ isLocal: false, journeyCounted, storage });
  journeyCounted = r.journeyCounted;
  r = countBeforeSuccess({ isLocal: false, journeyCounted, storage });
  journeyCounted = r.journeyCounted;
  r = countBeforeSuccess({ isLocal: false, journeyCounted, storage });
  journeyCounted = r.journeyCounted;
  check("journey: redoing the first recording twice counts once", readLiveSessions(storage) === 1, `used=${readLiveSessions(storage)}`);
  // "After" recording is never blocked.
  check(
    "journey: after recording allowed even when count is full",
    canStartBeforeSession({ isLocal: false, journeyCounted: true, used: 2 }) === true,
  );
  // Second journey counts a second session.
  journeyCounted = false;
  r = countBeforeSuccess({ isLocal: false, journeyCounted, storage });
  journeyCounted = r.journeyCounted;
  check("journey: second journey counts a second session", readLiveSessions(storage) === 2);
  // Third journey is blocked; redo inside second is not.
  check(
    "journey: third new journey is blocked",
    canStartBeforeSession({ isLocal: false, journeyCounted: false, used: 2 }) === false,
  );
  check(
    "journey: redo inside a started journey is not blocked",
    canStartBeforeSession({ isLocal: false, journeyCounted: true, used: 2 }) === true,
  );
  // Localhost never counts or blocks.
  resetLiveSessions(storage);
  const local = countBeforeSuccess({ isLocal: true, journeyCounted: false, storage });
  check("journey: localhost never counts", local.counted === false && readLiveSessions(storage) === 0);
  check(
    "journey: localhost never blocked",
    canStartBeforeSession({ isLocal: true, journeyCounted: false, used: 2 }) === true,
  );
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
