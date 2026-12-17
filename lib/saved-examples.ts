// Saved example journeys: pre-recorded audio, pre-muffled at Beginner, with
// word timings from Scribe (run once, 17 Dec 2026). No API calls at runtime.
// The word list still decides which words are lost (lostWordsAtLevel).

export type SavedWord = { word: string; start: number; end: number };
export type SavedHint = { word: string; hint: string };

export type SavedExample = {
  id: "stomach" | "scissors";
  title: string;
  before: { words: SavedWord[]; originalUrl: string; beginnerUrl: string };
  after: {
    words: SavedWord[];
    suggestion: string;
    beginnerUrl: string;
    hints: SavedHint[];
  };
};

export type SavedExampleId = SavedExample["id"];

export const SAVED_EXAMPLE_ORDER: SavedExampleId[] = ["stomach", "scissors"];

export const SAVED_EXAMPLES: Record<SavedExampleId, SavedExample> = {
  stomach: {
    id: "stomach",
    title: "Stomach ache",
    before: {
      originalUrl: "/saved-example/stomach-before-original.mp3",
      beginnerUrl: "/saved-example/stomach-before-beginner.mp3",
      words: [
        { word: "Srinivas", start: 2.22, end: 3.02 },
        { word: "is", start: 3.08, end: 3.28 },
        { word: "late", start: 3.4, end: 3.68 },
        { word: "to", start: 3.72, end: 3.88 },
        { word: "class", start: 3.96, end: 4.4 },
        { word: "because", start: 4.5, end: 5.04 },
        { word: "he", start: 5.18, end: 5.3 },
        { word: "has", start: 5.34, end: 5.52 },
        { word: "a", start: 5.58, end: 5.66 },
        { word: "stomach", start: 5.78, end: 6.18 },
        { word: "ache.", start: 6.22, end: 6.5 },
        { word: "He", start: 7.7, end: 7.84 },
        { word: "needs", start: 7.92, end: 8.24 },
        { word: "to", start: 8.32, end: 8.42 },
        { word: "go", start: 8.48, end: 8.68 },
        { word: "to", start: 8.76, end: 8.84 },
        { word: "the", start: 8.9, end: 8.98 },
        { word: "clinic", start: 9.04, end: 9.56 },
        { word: "and", start: 9.82, end: 10 },
        { word: "get", start: 10.1, end: 10.28 },
        { word: "a", start: 10.34, end: 10.42 },
        { word: "tablet.", start: 10.5, end: 11.08 },
      ],
    },
    after: {
      suggestion:
        "Srinivas is late to class because his stomach hurts. He needs to see the doctor and get medicine.",
      beginnerUrl: "/saved-example/stomach-after-beginner.mp3",
      hints: [{ word: "stomach", hint: "Point to your stomach." }],
      words: [
        { word: "Srinivas", start: 2.36, end: 3.14 },
        { word: "is", start: 3.2, end: 3.4 },
        { word: "late", start: 3.54, end: 3.8 },
        { word: "to", start: 3.82, end: 3.96 },
        { word: "class", start: 4, end: 4.38 },
        { word: "because", start: 4.46, end: 4.98 },
        { word: "his", start: 5.04, end: 5.26 },
        { word: "stomach", start: 5.38, end: 5.82 },
        { word: "hurts.", start: 5.94, end: 6.44 },
        { word: "He", start: 7.58, end: 7.72 },
        { word: "needs", start: 7.78, end: 8.1 },
        { word: "to", start: 8.18, end: 8.3 },
        { word: "see", start: 8.4, end: 8.66 },
        { word: "the", start: 8.74, end: 8.84 },
        { word: "doctor", start: 8.88, end: 9.46 },
        { word: "and", start: 9.64, end: 9.88 },
        { word: "get", start: 9.96, end: 10.22 },
        { word: "medicine.", start: 10.32, end: 10.88 },
      ],
    },
  },
  scissors: {
    id: "scissors",
    title: "Scissors",
    before: {
      originalUrl: "/saved-example/a-sentence-original.mp3",
      beginnerUrl: "/saved-example/a-sentence-beginner.mp3",
      words: [
        { word: "Could", start: 2.1, end: 2.82 },
        { word: "you", start: 2.82, end: 3.06 },
        { word: "grab", start: 3.06, end: 3.42 },
        { word: "the", start: 3.42, end: 3.64 },
        { word: "scissors", start: 3.64, end: 4.0 },
        { word: "from", start: 4.0, end: 4.66 },
        { word: "the", start: 4.66, end: 5.0 },
        { word: "drawer", start: 5.0, end: 5.8 },
        { word: "and", start: 5.8, end: 6.3 },
        { word: "cut", start: 6.3, end: 7.28 },
        { word: "along", start: 7.28, end: 7.62 },
        { word: "the", start: 7.62, end: 7.96 },
        { word: "dotted", start: 7.96, end: 8.22 },
        { word: "line", start: 8.22, end: 8.66 },
      ],
    },
    after: {
      suggestion: "Take the scissors, cut on this line.",
      beginnerUrl: "/saved-example/scissors-after-beginner.mp3",
      hints: [{ word: "scissors", hint: "Hold up the scissors." }],
      words: [
        { word: "Take", start: 1.94, end: 2.22 },
        { word: "the", start: 2.28, end: 2.38 },
        { word: "scissors,", start: 2.46, end: 3.08 },
        { word: "cut", start: 3.8, end: 4.04 },
        { word: "on", start: 4.12, end: 4.26 },
        { word: "this", start: 4.32, end: 4.54 },
        { word: "line.", start: 4.7, end: 5.02 },
      ],
    },
  },
};
