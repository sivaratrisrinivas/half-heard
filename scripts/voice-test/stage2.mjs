// Stage 2 — pick how we get the voice.
// 10 invented-word sentences x 3 methods = 30 clips, shuffled so the method is not visible.
//   A = clone from the single demo sentence (hh-test-a)
//   B = clone from the setup passage (hh-test-b)
//   C = a ready-made voice from the account's voice library
// All 30 use the model chosen in stage 1 (pass --model).
// Writes shuffled clip-01..clip-30, a blank scores.csv, and a hidden key.json.
//
// Usage: node scripts/voice-test/stage2.mjs --model eleven_v4
import fs from 'node:fs';
import path from 'node:path';
import {
  LOCAL, requireModels, listVoices, speakWithTimestamps, saveClip,
  alignmentOk, checkBudget, spentSoFar,
} from './lib.mjs';

// --- args ---
const argi = process.argv.indexOf('--model');
const MODEL = argi !== -1 ? process.argv[argi + 1] : null;
if (!MODEL) {
  console.error('Pass the model chosen in stage 1, e.g.:  node scripts/voice-test/stage2.mjs --model eleven_v4');
  process.exit(1);
}
await requireModels([MODEL]);

// Same 10 sentences for every method, all containing invented words.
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

// --- voices ---
const ids = JSON.parse(fs.readFileSync(path.join(LOCAL, 'voice-ids.json'), 'utf8'));
const voices = await listVoices();
const premade = voices.filter((v) => !v.name.startsWith('hh-'));
if (premade.length === 0) {
  throw new Error('No ready-made voice found on the account (every voice starts with "hh-"). Cannot run method C.');
}
const cVoice = premade[0];
console.log(`Method C uses the ready-made voice "${cVoice.name}".`);

const methods = {
  A: { voiceId: ids.a, label: 'clone from the single sentence' },
  B: { voiceId: ids.b, label: 'clone from the setup passage' },
  C: { voiceId: cVoice.voice_id, label: `ready-made voice "${cVoice.name}"` },
};

// --- budget ---
const texts = [];
for (const _ of Object.keys(methods)) for (const s of SENTENCES) texts.push(s);
await checkBudget(`stage 2 (10 sentences x 3 methods = 30 clips, model ${MODEL})`, texts);

// --- generate ---
const outDir = path.join(LOCAL, 'out', 'clips');
fs.mkdirSync(outDir, { recursive: true });
const generated = [];
for (const [method, { voiceId }] of Object.entries(methods)) {
  const t0 = Date.now();
  for (const [i, sentence] of SENTENCES.entries()) {
    const result = await speakWithTimestamps(voiceId, sentence, MODEL);
    if (!alignmentOk(result)) {
      console.warn(`WARNING: no character timings for method ${method}, sentence ${i + 1}.`);
    }
    generated.push({ method, sentence, result });
  }
  console.log(`Method ${method} (${methods[method].label}): ${(((Date.now() - t0) / 1000) / 60).toFixed(1)} min for 10 clips.`);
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
  key[`clip-${n}`] = { method: g.method, sentence: g.sentence };
  rows.push(`clip-${n},,,`);
});

fs.writeFileSync(path.join(LOCAL, 'key.json'), JSON.stringify(key, null, 2));
fs.writeFileSync(path.join(LOCAL, 'scores.csv'), rows.join('\n') + '\n');

console.log(`\n30 shuffled clips are in ${outDir}`);
console.log(`Blank scoring sheet: ${path.join(LOCAL, 'scores.csv')}`);
console.log(`Hidden key (do not open until you have scored all 30): ${path.join(LOCAL, 'key.json')}`);
console.log(`Credits spent so far: ${await spentSoFar()}`);
console.log('\nListen to clip-01 .. clip-30 in any player. For each clip fill scores.csv:');
console.log('  natural: y or n');
console.log('  like_me_self: y or n (you)');
console.log('  like_me_other: y or n (the second person)');
console.log('Leave the like_me columns empty if the clip is a ready-made voice (you will not know which).');
console.log('When all 30 rows are filled, run:  node scripts/voice-test/score.mjs');
