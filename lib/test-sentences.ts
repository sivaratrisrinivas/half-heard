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
    note: "Saved example 1; demo sentence",
  },
  {
    id: "test-02",
    sentence: "Skim the passage, then jot down the gist in your own words.",
    note: "Saved example 2",
  },
  {
    id: "test-03",
    sentence: "Swap worksheets with your neighbour and underline anything that looks odd.",
    note: "Saved example 3",
  },
  {
    id: "test-04",
    sentence: "Worksheet first, then read the passage.",
    note: "Lost word first",
  },
  {
    id: "test-05",
    sentence: "Please open your books and sketch the diagram.",
    note: "Lost word last",
  },
  {
    id: "test-06",
    sentence: "We will analyse the experiment in pairs.",
    note: "Two lost words together",
  },
  {
    id: "test-07",
    sentence: "Jot the gist on your pad.",
    note: "Very short words",
  },
  {
    id: "test-08",
    sentence: "Snip the strap and swap seats.",
    note: "Words starting and ending with s",
  },
  {
    id: "test-09",
    sentence: "Circle the nouns and verbs.",
    note: "Words ending with s",
  },
  {
    id: "test-10",
    sentence: "Hand in your worksheet before the bell.",
    note: "One lost word (BRIEF test case)",
  },
];
