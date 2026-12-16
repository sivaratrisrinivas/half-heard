// Clone the two test voices: A from the single demo sentence, B from the setup passage.
// Recordings are expected in .voice-test/recordings/ (see the ticket notes). Git ignores all of this.
//
// Usage: node scripts/voice-test/clone.mjs
import fs from 'node:fs';
import path from 'node:path';
import {
  LOCAL, cloneVoice, findRecording, ensureMp3, checkBudget, spentSoFar,
} from './lib.mjs';

const IDS_PATH = path.join(LOCAL, 'voice-ids.json');

const a = await findRecording('a-sentence'); // the demo sentence, said once, normal words
const b = await findRecording('b-passage');  // docs/voice-passage.md read aloud

// Cloning itself is not billed per character, but measure the balance anyway.
await checkBudget('clone A and B', []);

const mp3a = ensureMp3(a);
const mp3b = ensureMp3(b);

const tA = Date.now();
const voiceA = await cloneVoice('hh-test-a', mp3a);
const timeA = ((Date.now() - tA) / 1000).toFixed(1);

const tB = Date.now();
const voiceB = await cloneVoice('hh-test-b', mp3b);
const timeB = ((Date.now() - tB) / 1000).toFixed(1);

fs.writeFileSync(IDS_PATH, JSON.stringify({ a: voiceA, b: voiceB }, null, 2));

console.log(`Cloned hh-test-a from ${path.basename(a)} in ${timeA}s.`);
console.log(`Cloned hh-test-b from ${path.basename(b)} in ${timeB}s.`);
console.log(`Voice IDs written to ${IDs_PATH} (gitignored).`);
console.log(`Credits spent so far: ${await spentSoFar()}`);
console.log('Next: node scripts/voice-test/stage1.mjs');
