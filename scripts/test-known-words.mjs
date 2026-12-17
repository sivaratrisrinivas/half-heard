// Ticket 08, part 1: "My class knows this" tests.
// Run: node scripts/test-known-words.mjs
import fs from "node:fs";
import {
  allowedWordsAtLevel,
  isKnownWord,
  knownWordForms,
  lostWordsAtLevel,
  wordFamilyForms,
} from "../lib/word-levels.mjs";
import { checkCandidate } from "../lib/fix-it.mjs";
import {
  addKnownWord,
  KNOWN_WORDS_KEY,
  readKnownWords,
  removeKnownWord,
} from "../lib/known-words.mjs";
import { ENGLISH_WORDS } from "../lib/english-words.mjs";
import { SAVED_EXAMPLES } from "../lib/saved-examples.ts";

const ENGLISH = new Set(ENGLISH_WORDS.split(" "));

function toWords(sentence) {
  return sentence
    .split(/\s+/)
    .filter(Boolean)
    .map((word, i) => ({ word, start: i, end: i + 1 }));
}

function lost(sentence, level, known = []) {
  const forms = known.length > 0 ? knownWordForms(known) : null;
  return lostWordsAtLevel(toWords(sentence), level, ENGLISH, forms).lost.map((l) =>
    l.word.replace(/[^A-Za-z']/g, "").toLowerCase(),
  );
}

let failures = 0;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok)
    console.log(`  got:      ${JSON.stringify(actual)}\n  expected: ${JSON.stringify(expected)}`);
}

// --- word families ---
const cutForms = wordFamilyForms("cut");
check("cut family covers cut, cuts, cutting", ["cut", "cuts", "cutting"].every((f) => cutForms.has(f)), true);
const dottedForms = wordFamilyForms("dotted");
check("dotted family covers dot, dots, dotted, dotting", ["dot", "dots", "dotted", "dotting"].every((f) => dottedForms.has(f)), true);
check("family does not leak to unrelated words (cutting does not cover scissors)", wordFamilyForms("cut").has("scissors"), false);

// --- lost words with known forms ---
check(
  "marked grab covers grab, grabs, grabbed, grabbing at Beginner",
  lost("Grab the paper. She grabs it. He grabbed it. They are grabbing it.", 1, ["grab"]),
  [],
);
check(
  "without the mark, grab forms are lost at Beginner",
  lost("Grab the paper. She grabs it. He grabbed it. They are grabbing it.", 1),
  ["grab", "grabs", "grabbed", "grabbing"],
);
check(
  "marking the inflected form (grabbing) covers the base form (grab)",
  lost("Grab the paper and keep grabbing it.", 1, ["grabbing"]),
  [],
);
check(
  "known words leave other lost words alone",
  lost("Grab the scissors and cut along the dotted line.", 1, ["grab"]),
  ["scissors", "dotted"],
);
check(
  "known word applies at every level",
  lost("He has a stomach ache.", 3, ["stomach", "ache"]),
  [],
);
check(
  "known irregular base covers its past form (go covers went)",
  lost("He went home.", 1, ["go"]),
  [],
);
check(
  "isKnownWord matches forms, not substrings",
  [isKnownWord("grabbing", knownWordForms(["grab"])), isKnownWord("grabby", knownWordForms(["grab"]))],
  [true, false],
);

// --- Fix it and the allowed word list ---
check("allowedWordsAtLevel includes a known word", allowedWordsAtLevel(1, ["grab"]).includes("grab"), true);
check("allowedWordsAtLevel does not include it without the mark", allowedWordsAtLevel(1).includes("grab"), false);
const original = "Grab the paper.";
const names = new Map();
check(
  "Fix it check rejects a candidate that keeps an unknown hard word",
  checkCandidate("Grab the paper.", 1, original, names, null).lost.length,
  1,
);
check(
  "Fix it check treats a known word as clear",
  checkCandidate("Grab the paper.", 1, original, names, knownWordForms(["grab"])).lost.length,
  0,
);
check(
  "Fix it check treats other forms of a known word as clear",
  checkCandidate("She grabs the paper.", 1, original, names, knownWordForms(["grab"])).lost.length,
  0,
);

// --- browser-only storage ---
function fakeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}
const store = fakeStorage();
check("empty storage reads no known words", readKnownWords(store), []);
let list = addKnownWord(store, [], "cut");
check("adding a word saves it in this browser", readKnownWords(store), ["cut"]);
list = addKnownWord(store, list, "Cut");
check("adding the same word twice is ignored", list, ["cut"]);
list = addKnownWord(store, list, "stomach");
check("a second word is added", readKnownWords(store), ["cut", "stomach"]);
list = removeKnownWord(store, list, "cutting");
check("undo from another form removes the marked word", list, ["stomach"]);
check("undo persists to this browser", readKnownWords(store), ["stomach"]);
store.setItem(KNOWN_WORDS_KEY, "not json");
check("broken storage falls back to empty", readKnownWords(store), []);
const blocked = {
  getItem: () => null,
  setItem: () => {
    throw new Error("blocked");
  },
  removeItem: () => {},
};
check("blocked storage still works for this visit", addKnownWord(blocked, [], "grab"), ["grab"]);

// --- saved examples always start in their original state ---
const stomachLost = lostWordsAtLevel(
  SAVED_EXAMPLES.stomach.before.words,
  1,
  ENGLISH,
).lost.map((l) => l.word.replace(/[^A-Za-z']/g, "").toLowerCase());
check(
  "saved example keeps its original lost words without known forms",
  stomachLost,
  ["stomach", "ache", "clinic", "tablet"],
);
const pageSource = fs.readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
check(
  "saved example loader computes lost words without known forms",
  /lostWordsAtLevel\(beforeWords,\s*1,\s*en\)/.test(pageSource) &&
    /const knownForms = savedId \? null : knownWordForms\(/.test(pageSource),
  true,
);
check(
  "Fix it request sends known words only for live sessions",
  /known:\s*knownWords/.test(pageSource) && /if \(savedId\) \{[\s\S]*?setFixState\("done"\);\s*return;/.test(pageSource),
  true,
);

process.exit(failures === 0 ? 0 : 1);
