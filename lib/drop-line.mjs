// The Compare headline: how many words a learner may miss, before and now,
// with the real numbers. Honest in every direction: fewer, none, the same,
// or more.

/** @param {number} n */
const words = (n) => (n === 1 ? "word" : "words");

/**
 * @param {number} before words missed in the first recording
 * @param {number} now words missed in the new recording
 * @returns {string}
 */
export function dropLine(before, now) {
  if (before === now) {
    return now === 0 ? "No missed words, before or now" : `Still ${now} missed ${words(now)}`;
  }
  if (now > before) return `Up from ${before} missed ${words(before)} to ${now}`;
  return `From ${before} missed ${words(before)} to ${now}`;
}
