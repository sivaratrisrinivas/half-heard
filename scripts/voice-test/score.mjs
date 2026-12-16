// Score shuffled clips against their hidden key.
// Usage: node scripts/voice-test/score.mjs [folder]
//   default folder: .voice-test          (stage 2)
//   retry folder:    .voice-test/retry
// Rule: 8 or more of 10 passes; 6 or 7 is a narrow fail (one retry allowed); 5 or less fails.
import fs from 'node:fs';
import path from 'node:path';
import { LOCAL } from './lib.mjs';

const dir = process.argv[2] ? path.resolve(process.argv[2]) : LOCAL;
const keyPath = path.join(dir, 'key.json');
const scoresPath = path.join(dir, 'scores.csv');
if (!fs.existsSync(keyPath) || !fs.existsSync(scoresPath)) {
  console.error(`Missing key.json or scores.csv in ${dir}. Usage: node scripts/voice-test/score.mjs [folder]`);
  process.exit(1);
}

const key = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
const lines = fs.readFileSync(scoresPath, 'utf8').trim().split(/\r?\n/);
const header = lines[0].split(',');
const rows = lines.slice(1).map((l) => {
  const cells = l.split(',');
  return Object.fromEntries(header.map((h, i) => [h, (cells[i] || '').trim().toLowerCase()]));
});

const missingNatural = rows.filter((r) => r.natural !== 'y' && r.natural !== 'n');
if (missingNatural.length) {
  console.log(`WARNING: ${missingNatural.length} row(s) missing a natural score: ${missingNatural.map((r) => r.clip).join(', ')}`);
}

const LABELS = {
  A: 'clone from the single sentence',
  B: 'clone from the setup passage',
  C: 'ready-made voice',
  A2: 'clone from the single sentence (louder recording)',
  B2: 'clone from the setup passage (louder recording)',
};

const perMethod = {};
for (const r of rows) {
  const k = key[r.clip];
  if (!k) continue;
  const m = k.method;
  const isClone = k.clone ?? m !== 'C';
  perMethod[m] ??= { natural: 0, likeSelf: 0, selfMarked: 0, likeOther: 0, otherMarked: 0, disagreements: [], n: 0, isClone };
  const p = perMethod[m];
  p.n += 1;
  if (r.natural === 'y') p.natural += 1;
  if (isClone) {
    if (r.like_me_self === 'y' || r.like_me_self === 'n') { p.selfMarked += 1; if (r.like_me_self === 'y') p.likeSelf += 1; }
    if (r.like_me_other === 'y' || r.like_me_other === 'n') { p.otherMarked += 1; if (r.like_me_other === 'y') p.likeOther += 1; }
    if (r.like_me_self && r.like_me_other && r.like_me_self !== r.like_me_other) {
      p.disagreements.push(`${r.clip}: self "${r.like_me_self}" vs other "${r.like_me_other}"`);
    }
  }
}

// 8+ passes, 6-7 narrow fail (one retry allowed), 5 or less fails.
function band(yes, marked, expected) {
  if (marked !== expected) return 'not fully marked';
  if (yes >= 8) return 'PASS';
  if (yes >= 6) return 'NARROW FAIL (one retry allowed)';
  return 'FAIL';
}

console.log(`\nScores for ${dir} (rule: 8+ of 10 passes; 6-7 narrow fail; 5 or less fails)\n`);
for (const m of Object.keys(perMethod)) {
  const p = perMethod[m];
  const label = LABELS[m] ?? m;
  const marks = [
    `natural ${p.natural}/${p.n} — ${band(p.natural, p.n, 10)}`,
  ];
  let overall = p.natural >= 8;
  if (p.isClone) {
    const selfBand = band(p.likeSelf, p.selfMarked, 10);
    const otherBand = band(p.likeOther, p.otherMarked, 10);
    marks.push(`sounds like me (self)  ${p.likeSelf}/${p.selfMarked} — ${selfBand}`);
    marks.push(`sounds like me (other) ${p.likeOther}/${p.otherMarked} — ${otherBand}`);
    overall = overall && selfBand === 'PASS' && otherBand === 'PASS';
    if (p.selfMarked < 10 || p.otherMarked < 10) {
      marks.push('WARNING: some like_me scores are blank; blank counts as not marked.');
    }
    if (p.disagreements.length) {
      marks.push(`The two scorers disagree on ${p.disagreements.length} clip(s): ${p.disagreements.join('; ')}`);
    } else {
      marks.push('The two scorers agree on every clip.');
    }
  }
  console.log(`Method ${m}${p.isClone ? '' : ' (natural only)'} — ${label}:`);
  for (const line of marks) console.log(`  ${line}`);
  console.log(`  overall: ${overall ? 'PASS' : 'FAIL'}\n`);
}
console.log('Stage 2 decision rule: choose A if it passes, otherwise B, otherwise C.');
console.log('For the retry folder: if A2 passes, method A (single sentence) wins; else if B2 passes, B wins; else C (a ready-made voice).');
