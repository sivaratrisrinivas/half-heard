// One small real-Redis test for ticket 08. Makes no ElevenLabs or Fireworks
// calls. Uses a unique test-* prefix, checks the limit scripts and TTLs, then
// deletes every key it created.
import fs from "node:fs";
import crypto from "node:crypto";
import { checkVisitorLimit, checkDailyCap, checkLimitsReady } from "../lib/limits.mjs";

const envText = fs.readFileSync(".env.local", "utf8");
for (const line of envText.split(/\r?\n/)) {
  const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
  if (!m) continue;
  let value = m[2].trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1);
  }
  process.env[m[1]] = value;
}
if (!process.env.KV_REST_API_URL || !process.env.KV_REST_API_TOKEN) {
  console.error("Missing KV_REST_API_URL or KV_REST_API_TOKEN in .env.local");
  process.exit(1);
}
if (!process.env.VISITOR_HASH_SECRET) {
  console.error("Missing VISITOR_HASH_SECRET in .env.local");
  process.exit(1);
}

async function redis(cmd, ...args) {
  const res = await fetch(process.env.KV_REST_API_URL.replace(/\/+$/, ""), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.KV_REST_API_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([cmd, ...args]),
  });
  if (!res.ok) throw new Error(`redis http ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error("redis command failed");
  return json.result;
}

const prefix = `test-${crypto.randomBytes(4).toString("hex")}`;
const visitor = "test-visitor";
const now = Date.now();
const day = new Date(now).toISOString().slice(0, 10);
const rlKey = `${prefix}:rl:transcribe:${visitor}`;
const concurrentVisitor = "test-visitor-concurrent";
const concurrentKey = `${prefix}:rl:transcribe:${concurrentVisitor}`;
const dailyKey = `${prefix}:daily:transcribe:${day}`;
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

try {
  let allowed = 0;
  let denied = 0;
  let source = "";
  for (let i = 0; i < 13; i++) {
    const r = await checkVisitorLimit({ route: "transcribe", visitor, now, prefix });
    source = r.source;
    if (r.allowed) allowed++;
    else denied++;
  }
  check("real Redis: sliding window allowed 12 of 13", allowed === 12 && denied === 1, `allowed=${allowed} denied=${denied}`);
  check("real Redis: used Redis, not memory fallback", source === "redis", `source=${source}`);
  const rlTtl = await redis("PTTL", rlKey);
  check("real Redis: visitor key expires", typeof rlTtl === "number" && rlTtl > 0 && rlTtl <= 3600000, `pttl=${rlTtl}`);

  // 20 requests at once against a limit of 12, on a separate visitor key.
  const concurrent = await Promise.all(
    Array.from({ length: 20 }, () =>
      checkVisitorLimit({ route: "transcribe", visitor: concurrentVisitor, now, prefix }),
    ),
  );
  const concAllowed = concurrent.filter((r) => r.allowed).length;
  const concDenied = concurrent.length - concAllowed;
  const concAllRedis = concurrent.every((r) => r.source === "redis");
  check(
    "real Redis: 20 at once allowed exactly 12",
    concAllowed === 12,
    `allowed=${concAllowed}`,
  );
  check(
    "real Redis: 20 at once denied exactly 8",
    concDenied === 8,
    `denied=${concDenied}`,
  );
  check("real Redis: 20 at once all used Redis", concAllRedis);
  const concUsed = await redis("ZCARD", concurrentKey);
  check("real Redis: 20 at once stored exactly 12", Number(concUsed) === 12, `zcard=${concUsed}`);

  process.env.TRANSCRIBE_DAILY = "2";
  const d1 = await checkDailyCap({ route: "transcribe", now, prefix });
  const d2 = await checkDailyCap({ route: "transcribe", now, prefix });
  const d3 = await checkDailyCap({ route: "transcribe", now, prefix });
  check("real Redis: daily cap allowed 2", d1.allowed && d2.allowed && d2.count === 2);
  check("real Redis: daily cap denied 3rd", !d3.allowed);
  check("real Redis: denied request did not raise daily count", d3.count === 2, `count=${d3.count}`);
  const dVal = await redis("GET", dailyKey);
  check("real Redis: stored daily count is 2", Number(dVal) === 2);
  const dTtl = await redis("TTL", dailyKey);
  check("real Redis: daily key expires", typeof dTtl === "number" && dTtl > 0 && dTtl <= 172800, `ttl=${dTtl}`);
  const ready = await checkLimitsReady();
  check("real Redis: health limits check is true", ready === true);
} finally {
  try {
    await redis("DEL", rlKey, concurrentKey, dailyKey);
    const left = await redis("EXISTS", rlKey, concurrentKey, dailyKey);
    console.log(`cleanup: test keys deleted (exists=${left})`);
  } catch {
    console.log("cleanup failed: could not delete test keys");
    failed++;
  }
  delete process.env.TRANSCRIBE_DAILY;
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
