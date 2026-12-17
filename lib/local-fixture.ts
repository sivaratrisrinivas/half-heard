// Localhost-only test fixture (ticket 05). Word timings for the saved
// example recording, so the level buttons and playback races can be
// clicked through without a microphone. Used only when isLocal is true
// and the local test checkbox is on; never in production.
// Source: .voice-test/method-m/word-timings-large.json (the timings the
// saved-example beginner clip was made with).

export type FixtureWord = { word: string; start: number; end: number };

export const FIXTURE_AUDIO_URL = "/saved-example/a-sentence-original.mp3";

export const FIXTURE_WORDS: FixtureWord[] = [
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
];
