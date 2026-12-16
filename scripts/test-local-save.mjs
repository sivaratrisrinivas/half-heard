// Proves the local save hook refuses when VERCEL is set, even with LOCAL_SAVE_DIR on.
import fs from "node:fs";
import path from "node:path";
import { saveLocally } from "../lib/local-save.mjs";

const dir = ".voice-test/ticket02-local-save-test";
const abs = path.resolve(process.cwd(), dir);
fs.rmSync(abs, { recursive: true, force: true });

const blocked = saveLocally({
  vercel: "1",
  dir,
  name: "blocked",
  wav: new Uint8Array([1, 2, 3]),
  speechJson: { text: "should not be written" },
});
const existsAfterBlocked = fs.existsSync(abs);
console.log("With VERCEL=1 and LOCAL_SAVE_DIR set:", blocked, "| dir exists:", existsAfterBlocked);

const allowed = saveLocally({
  vercel: undefined,
  dir,
  name: "allowed",
  wav: new Uint8Array([1, 2, 3]),
  speechJson: { text: "written locally" },
});
const existsAfterAllowed = fs.existsSync(path.join(abs, "allowed.wav"));
console.log("Without VERCEL, with LOCAL_SAVE_DIR set:", allowed, "| file exists:", existsAfterAllowed);

fs.rmSync(abs, { recursive: true, force: true });

if (blocked.saved || existsAfterBlocked) {
  console.error("FAIL: hook wrote files with VERCEL set");
  process.exit(1);
}
if (!allowed.saved || !existsAfterAllowed) {
  console.error("FAIL: hook did not write locally when VERCEL was unset");
  process.exit(1);
}
console.log("PASS");
