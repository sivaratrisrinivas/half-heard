// Delete every test voice from ElevenLabs and prove none remain.
// Deletes voices whose name starts with hh-test (the only names these scripts create).
//
// Usage: node scripts/voice-test/delete-voices.mjs
import { listVoices, deleteVoice } from './lib.mjs';

const before = await listVoices();
const mine = before.filter((v) => v.name.startsWith('hh-test-'));
console.log(`Found ${mine.length} test voice(s) to delete: ${mine.map((v) => v.name).join(', ') || '(none)'}`);
for (const v of mine) {
  await deleteVoice(v.voice_id);
  console.log(`Deleted ${v.name}.`);
}
const after = await listVoices();
const leftover = after.filter((v) => v.name.startsWith('hh-test-'));
if (leftover.length) {
  throw new Error(`Test voices still remaining: ${leftover.map((v) => v.name).join(', ')}. Delete them by hand.`);
}
console.log(`\nAll test voices deleted. ${after.length} voice(s) remain on the account (none prefixed hh-test-).`);
console.log('Local .voice-test/ files stay on this machine only (gitignored). You may delete that folder by hand.');
