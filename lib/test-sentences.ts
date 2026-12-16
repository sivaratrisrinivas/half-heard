// Ticket 02 handwritten lost-word list (rough pass; ticket 03 replaces this).

export type TestSentence = {
  id: string;
  sentence: string;
  lostWords: string[];
  note: string;
};

export const TEST_SENTENCES: TestSentence[] = [
  {
    id: "test-01",
    sentence: "Could you grab the scissors from the drawer and cut along the dotted line?",
    lostWords: ["grab", "scissors", "drawer", "dotted"],
    note: "saved example 1; demo sentence",
  },
  {
    id: "test-02",
    sentence: "Skim the passage, then jot down the gist in your own words.",
    lostWords: ["skim", "passage", "jot", "gist"],
    note: "saved example 2",
  },
  {
    id: "test-03",
    sentence: "Swap worksheets with your neighbour and underline anything that looks odd.",
    lostWords: ["swap", "worksheets", "neighbour", "underline"],
    note: "saved example 3",
  },
  {
    id: "test-04",
    sentence: "Worksheet first, then read the passage.",
    lostWords: ["worksheet", "passage"],
    note: "lost word first",
  },
  {
    id: "test-05",
    sentence: "Please open your books and sketch the diagram.",
    lostWords: ["sketch", "diagram"],
    note: "lost word last",
  },
  {
    id: "test-06",
    sentence: "We will analyse the experiment in pairs.",
    lostWords: ["analyse", "experiment"],
    note: "two lost words together",
  },
  {
    id: "test-07",
    sentence: "Jot the gist on your pad.",
    lostWords: ["jot", "gist", "pad"],
    note: "very short words",
  },
  {
    id: "test-08",
    sentence: "Snip the strap and swap seats.",
    lostWords: ["snip", "strap", "swap", "seats"],
    note: "words starting and ending with s",
  },
  {
    id: "test-09",
    sentence: "Circle the nouns and verbs.",
    lostWords: ["circle", "nouns", "verbs"],
    note: "words ending with s",
  },
  {
    id: "test-10",
    sentence: "Hand in your worksheet before the bell.",
    lostWords: ["worksheet"],
    note: "one lost word (BRIEF test case)",
  },
];
