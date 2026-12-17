// Credit protection for the paid services (ticket 08).
//
// Counters live in the Vercel Marketplace Redis (Upstash REST API) so every
// copy of the server sees the same numbers. Only counters, expiry times and a
// scrambled visitor code are stored here: never recordings, sentences, raw IP
// addresses or keys. If Redis is unreachable the same limits still apply per
// server copy using an in-memory fallback.
import crypto from "node:crypto";

export const HOUR_MS = 60 * 60 * 1000;
const DAILY_TTL_SECONDS = 2 * 24 * 60 * 60;
const CREDIT_CACHE_MS = 5 * 60 * 1000;
const REDIS_TIMEOUT_MS = 2000;
const CREDIT_TIMEOUT_MS = 2500;

function envInt(name, fallback) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

export function limitsFor(route) {
  const isTranscribe = route === "transcribe";
  return {
    hourly: envInt(isTranscribe ? "TRANSCRIBE_HOURLY" : "FIX_HOURLY", isTranscribe ? 12 : 16),
    daily: envInt(isTranscribe ? "TRANSCRIBE_DAILY" : "FIX_DAILY", 60),
  };
}

export function creditFloor() {
  const n = Number(process.env.CREDIT_FLOOR);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 500;
}

// Production, preview and local share one database, so every key starts with
// the Vercel environment name (VERCEL_ENV is set by Vercel; local dev has no
// VERCEL_ENV and uses "local").
export function envPrefix(env = process.env) {
  return env.VERCEL_ENV || "local";
}

// A per-process random secret, used only when VISITOR_HASH_SECRET is missing.
// Never a built-in default. Without the env secret the visitor limit stays in
// memory (see limitsUseRedis), so this random key never needs to match across
// server copies.
const processSecret = crypto.randomBytes(32).toString("hex");

export function hasVisitorSecret(env = process.env) {
  return Boolean(env.VISITOR_HASH_SECRET && env.VISITOR_HASH_SECRET.trim());
}

// Visitor code: HMAC-SHA256 of the IP address only (from the header Vercel
// sets), with a secret from the environment. A plain hash of an IP could be
// reversed by trying all addresses; with the secret it cannot. No user agent.
export function visitorKey(req, env = process.env) {
  const raw =
    req.headers.get("x-vercel-forwarded-for") ||
    req.headers.get("x-real-ip") ||
    (req.headers.get("x-forwarded-for") || "").split(",")[0] ||
    "unknown";
  const ip = raw.trim() || "unknown";
  const secret = hasVisitorSecret(env) ? env.VISITOR_HASH_SECRET : processSecret;
  return crypto.createHmac("sha256", secret).update(ip).digest("hex").slice(0, 32);
}

function redisConfig(env = process.env) {
  const url = env.KV_REST_API_URL;
  const token = env.KV_REST_API_TOKEN;
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ""), token };
}

// Shared Redis counters are used only when the visitor secret and the KV
// settings are all present. If anything is missing the limits still work in
// memory for each server copy.
function limitsUseRedis(env = process.env) {
  return Boolean(hasVisitorSecret(env) && redisConfig(env));
}

async function redisCommand(cmd, ...args) {
  const cfg = redisConfig();
  if (!cfg) throw new Error("redis not configured");
  const res = await fetch(cfg.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([cmd, ...args]),
    signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`redis http ${res.status}`);
  const json = await res.json();
  if (json && json.error) throw new Error("redis error");
  return json ? json.result : null;
}

// Sliding window, atomic: remove old entries, count, and add only if under
// the limit, all inside one Lua script. Denied requests are not recorded.
const SLIDING_SCRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]
redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)
local count = redis.call('ZCARD', key)
if count >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retry = window
  if oldest[2] then
    retry = math.max(0, (tonumber(oldest[2]) + window) - now)
  end
  return {0, count, retry}
end
redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window)
return {1, count + 1, 0}
`;

// Daily cap, atomic: read first, and increase only when under the cap, so a
// rejected request never uses up the daily cap.
const DAILY_SCRIPT = `
local key = KEYS[1]
local cap = tonumber(ARGV[1])
local ttl = tonumber(ARGV[2])
local c = tonumber(redis.call('GET', key) or '0')
if c >= cap then
  return {0, c}
end
c = redis.call('INCR', key)
if c == 1 then
  redis.call('EXPIRE', key, ttl)
end
return {1, c}
`;

// In-memory fallback, same semantics as the Redis scripts. One process only.
const memory = new Map();

function memorySliding(key, now, window, limit) {
  const cutoff = now - window;
  const entries = (memory.get(key) || []).filter((t) => t > cutoff);
  if (entries.length >= limit) {
    memory.set(key, entries);
    return {
      allowed: false,
      remaining: 0,
      retryAfterMs: Math.max(0, entries[0] + window - now),
      limit,
    };
  }
  entries.push(now);
  memory.set(key, entries);
  return { allowed: true, remaining: limit - entries.length, retryAfterMs: 0, limit };
}

function memoryDaily(key, cap, now) {
  const entry = memory.get(key);
  const count = entry && entry.expiresAt > now ? entry.count : 0;
  if (count >= cap) return { allowed: false, count, cap };
  const next = count + 1;
  memory.set(key, { count: next, expiresAt: now + DAILY_TTL_SECONDS * 1000 });
  return { allowed: true, count: next, cap };
}

export async function checkVisitorLimit({
  route,
  visitor,
  now = Date.now(),
  prefix = envPrefix(),
}) {
  const { hourly: limit } = limitsFor(route);
  const key = `${prefix}:rl:${route}:${visitor}`;
  if (!limitsUseRedis()) return { ...memorySliding(key, now, HOUR_MS, limit), source: "memory" };
  try {
    const result = await redisCommand(
      "EVAL",
      SLIDING_SCRIPT,
      1,
      key,
      String(now),
      String(HOUR_MS),
      String(limit),
      `${now}:${crypto.randomUUID()}`,
    );
    const allowed = Number(result[0]) === 1;
    const used = Number(result[1]);
    return {
      allowed,
      remaining: allowed ? Math.max(0, limit - used) : 0,
      retryAfterMs: Number(result[2]) || 0,
      limit,
      source: "redis",
    };
  } catch {
    return { ...memorySliding(key, now, HOUR_MS, limit), source: "memory" };
  }
}

export async function checkDailyCap({ route, now = Date.now(), prefix = envPrefix() }) {
  const { daily: cap } = limitsFor(route);
  const day = new Date(now).toISOString().slice(0, 10);
  const key = `${prefix}:daily:${route}:${day}`;
  if (!limitsUseRedis()) return { ...memoryDaily(key, cap, now), source: "memory" };
  try {
    const result = await redisCommand(
      "EVAL",
      DAILY_SCRIPT,
      1,
      key,
      String(cap),
      String(DAILY_TTL_SECONDS),
    );
    return {
      allowed: Number(result[0]) === 1,
      count: Number(result[1]),
      cap,
      source: "redis",
    };
  } catch {
    return { ...memoryDaily(key, cap, now), source: "memory" };
  }
}

// Read ElevenLabs credits left (free call, uses no credits). Cached for five
// minutes in Redis. If the check itself fails, allow the request and rely on
// the daily cap.
export async function checkElevenLabsCredits({
  now = Date.now(),
  prefix = envPrefix(),
  env = process.env,
} = {}) {
  const cacheKey = `${prefix}:credits:elevenlabs`;
  let cached = null;
  if (limitsUseRedis(env)) {
    try {
      cached = await redisCommand("GET", cacheKey);
    } catch {
      cached = null;
    }
  }
  if (cached === null) {
    const entry = memory.get(cacheKey);
    if (entry && entry.expiresAt > now) cached = entry.value;
  }
  if (cached === "low" || cached === "ok") return { low: cached === "low", cached: true };

  const key = env.ELEVENLABS_API_KEY;
  if (!key) return { low: false, failed: true };
  let remaining;
  try {
    const res = await fetch("https://api.elevenlabs.io/v1/user/subscription", {
      headers: { "xi-api-key": key },
      signal: AbortSignal.timeout(CREDIT_TIMEOUT_MS),
    });
    if (!res.ok) return { low: false, failed: true };
    const json = await res.json();
    const limit = Number(json.character_limit);
    const used = Number(json.character_count);
    if (!Number.isFinite(limit) || !Number.isFinite(used)) {
      return { low: false, failed: true };
    }
    remaining = limit - used;
  } catch {
    return { low: false, failed: true };
  }

  const low = remaining < creditFloor();
  const value = low ? "low" : "ok";
  let stored = false;
  if (limitsUseRedis(env)) {
    try {
      await redisCommand("SET", cacheKey, value, "PX", String(CREDIT_CACHE_MS));
      stored = true;
    } catch {
      stored = false;
    }
  }
  if (!stored) {
    memory.set(cacheKey, { value, expiresAt: now + CREDIT_CACHE_MS });
  }
  return { low, remaining };
}

// Health check: true only when the visitor secret is set and Redis answers.
// No values or error details are returned.
export async function checkLimitsReady(env = process.env) {
  if (!limitsUseRedis(env)) return false;
  const cfg = redisConfig(env);
  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(["PING"]),
      signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
    });
    if (!res.ok) return false;
    const json = await res.json();
    return Boolean(json && json.result === "PONG");
  } catch {
    return false;
  }
}

// Test helper: forget in-memory fallback state.
export function resetMemoryLimits() {
  memory.clear();
}
