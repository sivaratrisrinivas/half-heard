// Fix it (ticket 06): simpler versions of a teacher's instruction, checked by
// the word list. The logic lives in lib/fix-it.mjs; this route only checks the
// request and turns failures into friendly messages. The sentence is never
// logged or stored.
import { FixItError, fixIt, parseLevel } from "../../../lib/fix-it.mjs";
import { checkDailyCap, checkVisitorLimit, visitorKey } from "../../../lib/limits.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_SENTENCE_CHARS = 500;
const MAX_NAMES = 30;
const MAX_KNOWN = 100;
const MAX_BODY_BYTES = 8 * 1024;

function badRequest(error: string) {
  return Response.json({ error }, { status: 400 });
}

function tooLarge() {
  return Response.json(
    { error: "That sentence is too long. Keep it to one instruction." },
    { status: 413 },
  );
}

// Read the body with a hard cap, even when Content-Length is missing or wrong.
async function readTextCapped(req: Request, max: number): Promise<string | null> {
  if (!req.body) return "";
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = "";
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
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return text;
  } finally {
    reader.releaseLock();
  }
}

export async function POST(req: Request) {
  // 1. Size and format checks, before any counter or paid call.
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return tooLarge();

  const raw = await readTextCapped(req, MAX_BODY_BYTES);
  if (raw === null) return tooLarge();

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return badRequest("We couldn't read that request.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return badRequest("We couldn't read that request.");
  }
  const { sentence, level, names, known, deadlineMs } = body as {
    sentence?: unknown;
    level?: unknown;
    names?: unknown;
    known?: unknown;
    deadlineMs?: unknown;
  };

  if (typeof sentence !== "string" || !sentence.trim()) {
    return badRequest("Say or type an instruction first.");
  }
  const clean = sentence.replace(/\s+/g, " ").trim();
  if (clean.length > MAX_SENTENCE_CHARS) {
    return badRequest("That sentence is too long. Keep it to one instruction.");
  }
  if (!/[A-Za-z]/.test(clean)) {
    return badRequest("Say or type an instruction first.");
  }
  const learnerLevel = parseLevel(level);
  if (learnerLevel === null) {
    return badRequest("Choose a learner level first.");
  }
  let markedNames: string[] = [];
  if (names !== undefined) {
    if (!Array.isArray(names) || names.length > MAX_NAMES) {
      return badRequest("The list of names is not valid.");
    }
    markedNames = names
      .filter((n): n is string => typeof n === "string")
      .map((n) => n.trim().slice(0, 60))
      .filter(Boolean);
  }

  let markedKnown: string[] = [];
  if (known !== undefined) {
    if (!Array.isArray(known) || known.length > MAX_KNOWN) {
      return badRequest("The list of known words is not valid.");
    }
    markedKnown = known
      .filter((n): n is string => typeof n === "string")
      .map((n) => n.trim().slice(0, 40))
      .filter(Boolean);
  }

  // 2. Visitor limit (16 an hour per IP, shared across server copies).
  const visitor = visitorKey(req);
  const visitorCheck = await checkVisitorLimit({ route: "fix", visitor });
  if (!visitorCheck.allowed) {
    return Response.json(
      {
        error: "Suggestions are resting. Try your own simpler sentence.",
        code: "visitor_limit",
        fallback: "own-sentence",
      },
      { status: 429 },
    );
  }

  // 3. Daily site cap (60 a day). Rejected requests do not use up the cap.
  const daily = await checkDailyCap({ route: "fix" });
  if (!daily.allowed) {
    return Response.json(
      {
        error: "Suggestions are resting. Try your own simpler sentence.",
        code: "daily_cap",
        fallback: "own-sentence",
      },
      { status: 429 },
    );
  }

  // 4. Paid call.
  try {
    const result = await fixIt({
      sentence: clean,
      level: learnerLevel,
      names: markedNames,
      known: markedKnown,
      deadlineMs:
        typeof deadlineMs === "number" && Number.isFinite(deadlineMs)
          ? deadlineMs
          : undefined,
    });
    return Response.json(result);
  } catch (err) {
    if (err instanceof FixItError) {
      if (err.kind === "timeout") {
        return Response.json(
          {
            error: "Suggestions are resting. Try your own simpler sentence.",
            code: "timeout",
            fallback: "own-sentence",
          },
          { status: 504 },
        );
      }
      if (err.kind === "config") {
        return Response.json(
          {
            error: "Suggestions are resting. Try your own simpler sentence.",
            code: "config",
            fallback: "own-sentence",
          },
          { status: 500 },
        );
      }
      return Response.json(
        {
          error: "Suggestions are resting. Try your own simpler sentence.",
          code: "service_failed",
          fallback: "own-sentence",
        },
        { status: 502 },
      );
    }
    return Response.json(
      {
        error: "Suggestions are resting. Try your own simpler sentence.",
        code: "service_failed",
        fallback: "own-sentence",
      },
      { status: 502 },
    );
  }
}
