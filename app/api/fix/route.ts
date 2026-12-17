// Fix it (ticket 06): simpler versions of a teacher's instruction, checked by
// the word list. The logic lives in lib/fix-it.mjs; this route only checks the
// request and turns failures into friendly messages. The sentence is never
// logged or stored.
import { FixItError, fixIt, parseLevel } from "../../../lib/fix-it.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_SENTENCE_CHARS = 500;
const MAX_NAMES = 30;

function badRequest(error: string) {
  return Response.json({ error }, { status: 400 });
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return badRequest("We couldn't read that request.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return badRequest("We couldn't read that request.");
  }
  const { sentence, level, names, deadlineMs } = body as {
    sentence?: unknown;
    level?: unknown;
    names?: unknown;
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

  try {
    const result = await fixIt({
      sentence: clean,
      level: learnerLevel,
      names: markedNames,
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
          { error: "Fix it took too long. Please try again in a moment." },
          { status: 504 },
        );
      }
      if (err.kind === "config") {
        return Response.json(
          { error: "Fix it isn't set up right now. Please try again later." },
          { status: 500 },
        );
      }
      return Response.json(
        { error: "Fix it isn't working right now. Please try again in a moment." },
        { status: 502 },
      );
    }
    return Response.json(
      { error: "Fix it isn't working right now. Please try again in a moment." },
      { status: 502 },
    );
  }
}
