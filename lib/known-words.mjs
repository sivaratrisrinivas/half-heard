// Words the teacher marked "My class knows this" (ticket 08).
// Kept in this browser only (localStorage). They are sent to our server
// only as plain words with a Fix it request, so suggestions skip them.
import { wordFamilyForms } from "./word-levels.mjs";

export const KNOWN_WORDS_KEY = "hh-known-words";
const MAX_KNOWN_WORDS = 200;

export function readKnownWords(storage) {
  try {
    const raw = storage.getItem(KNOWN_WORDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((w) => typeof w === "string" && w.trim())
      .map((w) => w.trim())
      .slice(0, MAX_KNOWN_WORDS);
  } catch {
    return [];
  }
}

export function writeKnownWords(storage, list) {
  try {
    storage.setItem(KNOWN_WORDS_KEY, JSON.stringify(list.slice(0, MAX_KNOWN_WORDS)));
  } catch {
    // storage blocked: the words still work for this visit
  }
}

export function addKnownWord(storage, list, word) {
  const clean = String(word ?? "").trim();
  if (!clean) return list;
  if (list.some((w) => w.toLowerCase() === clean.toLowerCase())) return list;
  const next = [...list, clean].slice(-MAX_KNOWN_WORDS);
  writeKnownWords(storage, next);
  return next;
}

// Undo works from any form: marking "cut" and tapping "cutting" removes "cut".
export function removeKnownWord(storage, list, word) {
  const clean = String(word ?? "").trim().toLowerCase();
  const forms = wordFamilyForms(clean);
  const next = list.filter((w) => {
    const lower = w.toLowerCase();
    if (lower === clean) return false;
    if (wordFamilyForms(w).has(clean) || forms.has(lower)) return false;
    return true;
  });
  writeKnownWords(storage, next);
  return next;
}
