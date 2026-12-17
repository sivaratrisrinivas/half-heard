// Two live sessions per browser (ticket 08).
//
// A session is one whole journey. It is counted only when a new "before"
// recording is transcribed successfully, so silence, errors and redoing the
// same step never use one up. The "after" recording of a journey that has
// started is never blocked by this limit. Saved examples and localhost never
// count.
export const LIVE_SESSION_KEY = "hh-live-sessions";
export const MAX_LIVE_SESSIONS = 2;

export function readLiveSessions(storage) {
  try {
    const n = Number.parseInt(storage.getItem(LIVE_SESSION_KEY) || "0", 10);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.min(MAX_LIVE_SESSIONS, n);
  } catch {
    return 0;
  }
}

// Can a "before" recording start? A journey already under way may always
// record again; localhost is never blocked.
export function canStartBeforeSession({ isLocal, journeyCounted, used }) {
  if (isLocal || journeyCounted) return true;
  return used < MAX_LIVE_SESSIONS;
}

// Called only after a "before" transcription succeeds. Returns the new count.
export function countBeforeSuccess({ isLocal, journeyCounted, storage }) {
  if (isLocal || journeyCounted) {
    return {
      counted: false,
      journeyCounted: Boolean(journeyCounted),
      used: readLiveSessions(storage),
    };
  }
  const used = Math.min(MAX_LIVE_SESSIONS, readLiveSessions(storage) + 1);
  try {
    storage.setItem(LIVE_SESSION_KEY, String(used));
  } catch {
    // storage blocked: the server limits still protect the services
  }
  return { counted: true, journeyCounted: true, used };
}

export function resetLiveSessions(storage) {
  try {
    storage.removeItem(LIVE_SESSION_KEY);
  } catch {
    // ignore
  }
}
