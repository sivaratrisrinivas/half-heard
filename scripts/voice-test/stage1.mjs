// Stage 1 — pick the speaking model.
// One invented-word sentence, spoken with all three candidate models on BOTH clones (A and B): 6 clips.
// Reports which models return character timings from the with-timestamps endpoint.
//
// Usage: node scripts/voice-test/stage1.mjs
import fs from 'node:fs';
import path from 'node:path';
import {
  LOCAL, requireModels, speakWithTimestamps, saveClip, alignmentOk, checkBudget, spentSoFar,
} from './lib.mjs';

const MODELS = ['eleven_v4', 'eleven_flash_v2_5', 'eleven_multilingual_v2'];
const SENTENCE = 'Could you brask the flimmers from the troaler and cut along the plonded line?';

// Confirm the three model ids really exist on this key before spending anything.
await requireModels(MODELS);

const ids = JSON.parse(fs.readFileSync(path.join(LOCAL, 'voice-ids.json'), 'utf8'));
const outDir = path.join(LOCAL, 'out', 'stage1');
fs.mkdirSync(outDir, { recursive: true });

const texts = [];
for (const _ of MODELS) for (const _2 of ['a', 'b']) texts.push(SENTENCE);
await checkBudget(`stage 1 (${MODELS.length} models x 2 clones = 6 clips)`, texts);

const report = [];
for (const model of MODELS) {
  for (const clone of ['a', 'b']) {
    const t0 = Date.now();
    const result = await speakWithTimestamps(ids[clone], SENTENCE, model);
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    const mp3 = path.join(outDir, `stage1_${model}_clone-${clone}.mp3`);
    saveClip(result, mp3, mp3.replace(/\.mp3$/, '.alignment.json'));
    report.push({ model, clone, seconds: secs, timings: alignmentOk(result) });
  }
}

console.log('\nStage 1 clips are in', outDir);
for (const r of report) {
  console.log(
    `${r.model} clone-${r.clone}: ${r.seconds}s, character timings: ${r.timings ? 'YES' : 'NO'}`
  );
}
console.log(`Credits spent so far: ${await spentSoFar()}`);
console.log('\nListen to the 6 clips, pick a favourite model and a second-choice model,');
console.log('then run:  node scripts/voice-test/stage2.mjs --model <favourite-model-id>');
