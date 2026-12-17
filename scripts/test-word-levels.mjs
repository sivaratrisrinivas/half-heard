// Ticket 03: word-level lookup tests and the 30-sentence check.
// Run: node scripts/test-word-levels.mjs
import { lostWordsAtLevel as lookup, LEVEL_NAMES, LEARNER_LEVELS } from "../lib/word-levels.mjs";
import { ENGLISH_WORDS } from "../lib/english-words.mjs";

// The English word list (SCOWL) is passed in, as the page does.
const ENGLISH = new Set(ENGLISH_WORDS.split(" "));
const lostWordsAtLevel = (words, learnerLevel) => lookup(words, learnerLevel, ENGLISH);

function toWords(sentence) {
  return sentence.split(/\s+/).filter(Boolean).map((word, i) => ({ word, start: i, end: i + 1 }));
}

function lostText(sentence, learnerLevel) {
  return lostWordsAtLevel(toWords(sentence), learnerLevel).lost
    .map((l) => `${l.word.replace(/[^A-Za-z']/g, "")}${l.level === null ? " (not in list)" : ` (${LEVEL_NAMES[l.level - 1]})`}`)
    .join(", ");
}

let failures = 0;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) console.log(`  got:      ${JSON.stringify(actual)}\n  expected: ${JSON.stringify(expected)}`);
}

// --- BRIEF.md test cases ---
const BRIEF_CASES = [
  {
    sentence: "Could you grab the scissors from the drawer and cut along the dotted line?",
    levels: { 1: ["grab", "scissors", "drawer", "dotted"], 2: ["grab", "dotted"], 3: [] },
  },
  {
    sentence: "Take the scissors. Cut on this line.",
    levels: { 1: ["scissors"], 2: [], 3: [] },
  },
  {
    sentence: "Hand in your worksheet before the bell.",
    levels: { 1: ["worksheet"], 2: ["worksheet"], 3: ["worksheet"] },
  },
];
for (const c of BRIEF_CASES) {
  for (const lvl of [1, 2, 3]) {
    const got = lostWordsAtLevel(toWords(c.sentence), lvl).lost.map((l) => l.word.replace(/[^a-z]/gi, "").toLowerCase());
    check(`BRIEF lvl${lvl}: ${c.sentence.slice(0, 40)}...`, got, c.levels[lvl]);
  }
}

// --- rules probes ---
check("contractions never lost (do/not A1)", lostWordsAtLevel(toWords("Don't let's I'm you're can't won't"), 1).lost.map((l) => l.word), []);
check("cannot -> can + not", lostWordsAtLevel(toWords("You cannot talk now."), 1).lost.map((l) => l.word), []);
check("base forms: ends->end, children->child, went->go (all A1)", lostWordsAtLevel(toWords("The show ends when the children went home."), 1).lost.map((l) => l.word), []);
check("drawer stays drawer (A2, not 'draw')", lostWordsAtLevel(toWords("drawer"), 2).lost.map((l) => l.level), []);
check("numbers never lost", lostWordsAtLevel(toWords("Turn to page 12 and do 3 a."), 1).lost.map((l) => l.word), []);
check("mid-sentence names never lost", lostWordsAtLevel(toWords("Hand your papers to Maria on the way out."), 1).lost.map((l) => l.word), []);
check("punctuation and capitals (sentence-start capitals are looked up, not treated as names)", lostWordsAtLevel(toWords("WORKSHEET! Worksheet worksheet."), 1).lost.length, 3);
check("British/American spelling both found (colour A1, analyze B1)", lostWordsAtLevel(toWords("Colour the circle and analyze it."), 3).lost.map((l) => l.word), []);
check("lowest level wins (underline listed A1 and B1)", lostWordsAtLevel(toWords("underline"), 1).lost.length, 0);
check("vocative at sentence start is a name (comma after)", lostWordsAtLevel(toWords("Ravi, please collect the books."), 1).lost.map((l) => l.word), []);
check("vocative rule does not eat real words (no comma after first word)", lostWordsAtLevel(toWords("Worksheet first, then read the passage."), 1).lost.map((l) => l.word), ["Worksheet", "passage."]);
check("allow-list: laptop/laptops/app/apps/website/websites/online/wifi", lostWordsAtLevel(toWords("Close your laptops, use the app, check the website and the wifi, go online."), 1).lost.map((l) => l.word), []);
check("allow-list applies at every level (laptop B2 overridden)", lostWordsAtLevel(toWords("laptops"), 3).lost.length, 0);
check("allow-list not extended: erase and worksheets stay lost", lostWordsAtLevel(toWords("Erase the board and pass the worksheets."), 1).lost.map((l) => l.word), ["Erase", "pass", "worksheets."]);

// --- sentence-start names (ticket 05) ---
// A sentence-start word in neither CEFR-J nor the English word list is a name.
for (const name of ["Srinivas", "Ravi", "Priya", "Aisha", "Wei"]) {
  check(
    `sentence-start name never lost: ${name}`,
    lostWordsAtLevel(toWords(`${name} is late to class.`), 1).lost.map((l) => l.word),
    [],
  );
}
check(
  "sentence-start name with possessive: Srinivas's",
  lostWordsAtLevel(toWords("Srinivas's books are here."), 1).lost.map((l) => l.word),
  [],
);
// Normal English words missing from CEFR-J must stay lost at Beginner.
for (const [word, sentence] of [
  ["Worksheet", "Worksheet first, then read the passage."],
  ["Skim", "Skim the passage."],
  ["Jot", "Jot the gist."],
  ["Swap", "Swap books with a friend."],
  ["Erase", "Erase the board."],
]) {
  const got = lostWordsAtLevel(toWords(sentence), 1).lost.map((l) => l.word.replace(/[^A-Za-z']/g, "").toLowerCase());
  check(`normal English word stays lost at Beginner: ${word}`, got.includes(word.toLowerCase()), true);
}
check(
  "sentence-start plural resolves through base form (Worksheets stays lost)",
  lostWordsAtLevel(toWords("Worksheets are on the desk."), 1).lost.map((l) => l.word),
  ["Worksheets"],
);
check(
  "demo candidate: Srinivas not lost; stomach, ache, clinic, tablet lost",
  lostWordsAtLevel(
    toWords("Srinivas is late to class because he has a stomach ache. He needs to go to the clinic and get a tablet."),
    1,
  ).lost.map((l) => l.word.replace(/[^A-Za-z']/g, "")),
  ["stomach", "ache", "clinic", "tablet"],
);
check(
  "teacher-marked name (This is a name) is never lost",
  lostWordsAtLevel(
    [
      { word: "Ravi", start: 0, end: 1, name: true },
      { word: "worksheet", start: 1, end: 2 },
    ],
    1,
  ).lost.map((l) => l.word),
  ["worksheet"],
);

// --- saved examples (recorded in ticket 03) ---
console.log("\nSaved examples:");
const SAVED = [
  "Could you grab the scissors from the drawer and cut along the dotted line?",
  "Skim the passage, then jot down the gist in your own words.",
  "Swap worksheets with your neighbour and underline anything that looks odd.",
];
for (const s of SAVED) {
  console.log(`  ${s}`);
  for (const [name, lvl] of [["Beginner", 1], ["Elementary", 2], ["Intermediate", 3]]) {
    console.log(`    ${name.padEnd(12)} ${lostText(s, lvl) || "(nothing lost)"}`);
  }
}

// --- 30 everyday classroom instructions ---
const CLASSROOM = [
  "Open your books to page twelve.",
  "Put your pens down and look at me.",
  "Can everyone hear me at the back?",
  "Work in pairs and check each other's answers.",
  "Write your name at the top of the page.",
  "Don't forget to bring your homework tomorrow.",
  "Please raise your hand if you have a question.",
  "Take out a piece of paper and a pencil.",
  "Let's go over the answers together.",
  "I'll give you five minutes to finish.",
  "Read the passage and underline the new words.",
  "Close your laptops and put them away.",
  "Line up quietly by the door.",
  "Whose turn is it to read next?",
  "Copy the date into your notebooks.",
  "Listen carefully and repeat after me.",
  "Can you spell that word for me, please?",
  "Pass the worksheets to the front.",
  "Try question three on your own first.",
  "Sit down and get your books out.",
  "We're going to practise the dialogue again.",
  "Match the words to the pictures.",
  "Keep your voice down in the corridor.",
  "Has everyone finished the exercise?",
  "Tidy up your desks before you leave.",
  "Hand your papers to Maria on the way out.",
  "Ravi, please collect the books.",
  "Erase the board, please.",
  "Stop talking and face the front.",
  "Check your spelling against the list.",
];

console.log(`\n30 classroom instructions (${CLASSROOM.length} sentences):`);
console.log("| # | Sentence | Beginner | Elementary | Intermediate |");
console.log("|---|---|---|---|---|");
CLASSROOM.forEach((s, i) => {
  console.log(`| ${i + 1} | ${s} | ${lostText(s, 1) || "—"} | ${lostText(s, 2) || "—"} | ${lostText(s, 3) || "—"} |`);
});

// --- stats: share a Beginner loses, and words lost only for being missing ---
let totalWords = 0;
let totalLost = 0;
const missingCounts = new Map();
const aboveLevelCounts = new Map();
for (const s of CLASSROOM) {
  const words = toWords(s);
  const report = lostWordsAtLevel(words, LEARNER_LEVELS.beginner);
  const countable = words.filter((w) => /[a-zA-Z]/.test(w.word) && !/\d/.test(w.word));
  totalWords += countable.length;
  totalLost += report.lost.length;
  for (const l of report.lost) {
    const key = l.word.replace(/[^A-Za-z']/g, "").toLowerCase();
    if (l.level === null) missingCounts.set(key, (missingCounts.get(key) ?? 0) + 1);
    else aboveLevelCounts.set(`${key} (${LEVEL_NAMES[l.level - 1]})`, (aboveLevelCounts.get(`${key} (${LEVEL_NAMES[l.level - 1]})`) ?? 0) + 1);
  }
}
console.log(`\nBeginner share across the ${CLASSROOM.length} sentences: ${totalLost}/${totalWords} words = ${(100 * totalLost / totalWords).toFixed(1)}%`);
console.log("Lost only because missing from the list (count):");
for (const [w, c] of [...missingCounts].sort((a, b) => b[1] - a[1])) console.log(`  ${w}: ${c}`);
console.log("Lost because above A1 (count):");
for (const [w, c] of [...aboveLevelCounts].sort((a, b) => b[1] - a[1])) console.log(`  ${w}: ${c}`);

process.exit(failures === 0 ? 0 : 1);
