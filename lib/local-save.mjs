// Local-only test recorder (ticket 02). Refuses to run on Vercel even if
// LOCAL_SAVE_DIR is set. Files go under .voice-test/ (Git-ignored).
import fs from "node:fs";
import path from "node:path";

export function saveLocally({ vercel, dir, name, wav, speechJson }) {
  if (vercel) {
    return { saved: false, reason: "refused: VERCEL is set" };
  }
  if (!dir) {
    return { saved: false, reason: "no LOCAL_SAVE_DIR set" };
  }
  const outDir = path.resolve(process.cwd(), dir);
  const rel = path.relative(process.cwd(), outDir);
  if (!rel.startsWith(".voice-test")) {
    return { saved: false, reason: "LOCAL_SAVE_DIR must be inside .voice-test" };
  }
  const safe = String(name || "recording").replace(/[^a-zA-Z0-9_-]/g, "") || "recording";
  fs.mkdirSync(outDir, { recursive: true });
  const wavPath = path.join(outDir, `${safe}.wav`);
  const jsonPath = path.join(outDir, `${safe}.json`);
  fs.writeFileSync(wavPath, wav);
  fs.writeFileSync(jsonPath, JSON.stringify(speechJson, null, 2));
  return { saved: true, files: [wavPath, jsonPath] };
}
