// Ticket 02 test sentences. The dropdown uses them to pick a recording
// name; lost words are computed from the CEFR-J list in
// lib/word-levels.mjs (ticket 03), not stored here.

export type TestSentence = {
  id: string;
  sentence: string;
  note: string;
};

export const TEST_SENTENCES: TestSentence[] = [
  {
    id: "test-01",
    sentence: "Could you grab the scissors from the drawer and cut along the dotted line?",
    note: "saved example 1; demo sentence",
  },
  {
    id: "test-02",
    sentence: "Skim the passage, then jot down the gist in your own words.",
    note: "saved example 2",
  },
  {
    id: "test-03",
    sentence: "Swap worksheets with your neighbour and underline anything that looks odd.",
    note: "saved example 3",
  },
  {
    id: "test-04",
    sentence: "Worksheet first, then read the passage.",
    note: "lost word first",
  },
  {
    id: "test-05",
    sentence: "Please open your books and sketch the diagram.",
    note: "lost word last",
  },
  {
    id: "test-06",
    sentence: "We will analyse the experiment in pairs.",
    note: "two lost words together",
  },
  {
    id: "test-07",
    sentence: "Jot the gist on your pad.",
    note: "very short words",
  },
  {
    id: "test-08",
    sentence: "Snip the strap and swap seats.",
    note: "words starting and ending with s",
  },
  {
    id: "test-09",
    sentence: "Circle the nouns and verbs.",
    note: "words ending with s",
  },
  {
    id: "test-10",
    sentence: "Hand in your worksheet before the bell.",
    note: "one lost word (BRIEF test case)",
  },
];
