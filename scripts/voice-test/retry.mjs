// The single stage-2 retry (ticket 00): the SAME clone methods A and B, but from louder
// recordings, still on eleven_multilingual_v2. Plus 5 decoy clips of the same ready-made
// voice used in stage 2. 25 clips, freshly shuffled, in .voice-test/retry/.
// Original recordings, clips, scores and key are left untouched.
//
// Usage: node scripts/voice-test/retry.mjs
import fs from 'node:fs';
import path from 'node:path';
import {
  LOCAL, requireModels, listVoices, cloneVoice, speakWithTimestamps, saveClip,
  alignmentOk, checkBudget, spentSoFar,
} from './lib.mjs';

const MODEL = 'eleven_multilingual_v2';
const DIR = path.join(LOCAL, 'retry');
const RECORDINGS = path.join(DIR, 'recordings');

// The same 10 sentences as stage 2 (same invented words).
const SENTENCES = [
  'Could you brask the flumbers from the troaler and cut along the plonded line?',
  'Please snorvel the page and jund down the gorm in your own words.',
  'Take the braskers and cut on this plonded line.',
  'Could you snorp the flumber from the troaler?',
  'Open your books and brask the troaling quietly.',
  'Write your name at the top of the plonded sheet.',
  'Can you snorvel the flumbers with your partner?',
  'We will brask the troaler after the bell.',
  'Please jund the gorm on my desk before you go.',
  'Look at the plonded picture and tell me what you snorp.',
];

await requireModels([MODEL]);

// --- loud copies (plain gain only, made beforehand with ffmpeg) ---
const loudA = path.join(RECORDINGS, 'a-sentence-loud.mp3');
const loudB = path.join(RECORDINGS, 'b-passage-loud.mp3');
for (const p of [loudA, loudB]) {
  if (!fs.existsSync(p)) throw new Error(`Missing louder copy: ${p}. Make it first (see ticket notes).`);
}

// --- the same ready-made voice as stage 2 ---
const voices = await listVoices();
const decoyVoice = voices.find((v) => !v.name.startsWith('hh-') && v.name.startsWith('Roger'));
if (!decoyVoice) throw new Error('Ready-made voice "Roger" not found on the account.');
console.log(`Decoy voice: ready-made "${decoyVoice.name}".`);

// --- clones ---
await checkBudget('retry: clone hh-test-a2 and hh-test-b2', []);
const tA = Date.now();
const a2 = await cloneVoice('hh-test-a2', loudA);
const timeA = ((Date.now() - tA) / 1000).toFixed(1);
const tB = Date.now();
const b2 = await cloneVoice('hh-test-b2', loudB);
const timeB = ((Date.now() - tB) / 1000).toFixed(1);
fs.writeFileSync(path.join(DIR, 'voice-ids.json'), JSON.stringify({ a2, b2, decoy: decoyVoice.voice_id }, null, 2));
console.log(`Cloned hh-test-a2 from the louder sentence in ${timeA}s, hh-test-b2 from the louder passage in ${timeB}s.`);

// --- job list: A2 and B2 speak all 10, decoys speak 5 of the same 10 ---
const shuffled = [...SENTENCES];
for (let i = shuffled.length - 1; i > 0; i--) {
  const j = Math.floor(Math.random() * (i + 1));
  [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
}
const decoySentences = shuffled.slice(0, 5);

const jobs = [];
for (const s of SENTENCES) jobs.push({ method: 'A2', clone: true, sentence: s, voiceId: a2 });
for (const s of SENTENCES) jobs.push({ method: 'B2', clone: true, sentence: s, voiceId: b2 });
for (const s of decoySentences) jobs.push({ method: 'C', clone: false, sentence: s, voiceId: decoyVoice.voice_id });

await checkBudget(`retry generation (${jobs.length} clips, model ${MODEL})`, jobs.map((j) => j.sentence));

// --- generate ---
const outDir = path.join(DIR, 'clips');
fs.mkdirSync(outDir, { recursive: true });
const generated = [];
const methodTime = {};
for (const job of jobs) {
  methodTime[job.method] ??= Date.now();
  const result = await speakWithTimestamps(job.voiceId, job.sentence, MODEL);
  if (!alignmentOk(result)) console.warn(`WARNING: no character timings for method ${job.method}: "${job.sentence}"`);
  generated.push({ ...job, result });
}
for (const m of Object.keys(methodTime)) {
  console.log(`Method ${m}: ${(((Date.now() - methodTime[m]) / 1000)).toFixed(1)}s for its clips.`);
}

// --- shuffle so the method is not visible ---
for (let i = generated.length - 1; i > 0; i--) {
  const j = Math.floor(Math.random() * (i + 1));
  [generated[i], generated[j]] = [generated[j], generated[i]];
}

const key = {};
const rows = ['clip,natural,like_me_self,like_me_other'];
generated.forEach((g, idx) => {
  const n = String(idx + 1).padStart(2, '0');
  const mp3 = path.join(outDir, `clip-${n}.mp3`);
  saveClip(g.result, mp3);
  key[`clip-${n}`] = { method: g.method, sentence: g.sentence, clone: g.clone };
  rows.push(`clip-${n},,,`);
});

fs.writeFileSync(path.join(DIR, 'key.json'), JSON.stringify(key, null, 2));
fs.writeFileSync(path.join(DIR, 'scores.csv'), rows.join('\n') + '\n');

console.log(`\n${generated.length} shuffled clips are in ${outDir}`);
console.log(`Blank scoring sheet: ${path.join(DIR, 'scores.csv')}`);
console.log(`Hidden key (do not open until all clips are scored): ${path.join(DIR, 'key.json')}`);
console.log(`Credits spent so far (whole ticket): ${await spentSoFar()}`);
console.log('\nFill every row with y/n in natural, like_me_self and like_me_other, then run:');
console.log('  node scripts/voice-test/score.mjs .voice-test/retry');
