// Real-browser checks for the redesigned screens.
//
// Needs a running server (production build recommended):
//   npm run build && npx next start -p 3123
//   BASE=http://localhost:3123 node scripts/test-ui-journeys.mjs
//
// Optional: HH_CHROMIUM_EXE (browser binary), HH_CHROMIUM_LIB_DIR (extra
// library folder for machines without system NSS/NSPR), SHOTS (folder for
// screenshots; default docs/screenshots/redesign).
//
// Uses a fake microphone and mocked /api/transcribe and /api/fix, so it
// never calls ElevenLabs or Fireworks.
import { chromium } from "playwright";
import fs from "node:fs";

const BASE = process.env.BASE || "http://localhost:3123";
const SHOTS = process.env.SHOTS || "docs/screenshots/redesign";
fs.mkdirSync(SHOTS, { recursive: true });

let passed = 0;
let failed = 0;
function ok(name, cond, extra = "") {
  if (cond) {
    passed++;
    console.log(`  pass ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name} ${extra}`);
  }
}

const SIZES = [
  ["phone", { width: 390, height: 844 }],
  ["laptop", { width: 1280, height: 800 }],
];

const BEFORE = "Could you grab the scissors from the drawer and cut along the dotted line?";
const AFTER = "Take the scissors. Cut on this line.";
const timed = (text, span) => {
  const parts = text.split(" ");
  const step = span / parts.length;
  return parts.map((word, i) => ({
    word,
    start: +(0.1 + i * step).toFixed(3),
    end: +(0.1 + i * step + step * 0.8).toFixed(3),
  }));
};
const FIX = {
  suggestion: "Take the scissors. Cut on this line.",
  hints: [{ word: "scissors", hint: "Hold up the scissors." }],
  lost: [{ word: "scissors", level: 2, levelName: "A2" }],
  unhintedLost: [],
  alternatives: [
    {
      suggestion: "Take the scissors and cut on the line.",
      hints: [{ word: "scissors", hint: "Hold up the scissors." }],
      lost: [{ word: "scissors", level: 2, levelName: "A2" }],
      unhintedLost: [],
    },
  ],
};

const env = { ...process.env };
if (process.env.HH_CHROMIUM_LIB_DIR) {
  env.LD_LIBRARY_PATH = [process.env.HH_CHROMIUM_LIB_DIR, process.env.LD_LIBRARY_PATH]
    .filter(Boolean)
    .join(":");
}
const browser = await chromium.launch({
  executablePath: process.env.HH_CHROMIUM_EXE || undefined,
  env,
  args: [
    "--no-sandbox",
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    "--autoplay-policy=no-user-gesture-required",
  ],
});

const HIDE_DEV = `nextjs-portal, .local { display: none !important; }`;

async function newPage(viewport, { reducedMotion, init } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const page = await context.newPage();
  if (reducedMotion) await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript((css) => {
    const add = () => {
      const st = document.createElement("style");
      st.textContent = css;
      document.head.appendChild(st);
    };
    if (document.readyState === "loading") addEventListener("DOMContentLoaded", add);
    else add();
  }, HIDE_DEV);
  if (init) await page.addInitScript(init);
  const api = [];
  const errors = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) api.push(new URL(r.url()).pathname);
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  return { page, context, api, errors };
}

const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` });
const box = (page, sel) => page.locator(sel).first().boundingBox();
const same = (a, b) => a && b && Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1;
const btn = (page, name) => page.getByRole("button", { name, exact: true });
const noOverflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

async function mockApis(page, { transcribeDelay = 0, fixDelay = 0, fix = FIX } = {}) {
  let calls = 0;
  await page.route("**/api/transcribe", async (route) => {
    calls++;
    if (transcribeDelay) await new Promise((r) => setTimeout(r, transcribeDelay));
    const text = calls === 1 ? BEFORE : AFTER;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ text, words: timed(text, 2.2) }),
    });
  });
  await page.route("**/api/fix", async (route) => {
    if (fixDelay) await new Promise((r) => setTimeout(r, fixDelay));
    await route.fulfill(
      typeof fix === "function"
        ? fix()
        : { status: 200, contentType: "application/json", body: JSON.stringify(fix) },
    );
  });
}

// Largest rendered font size among visible text on the page.
const largestText = (page) =>
  page.evaluate(() => {
    let best = { size: 0, cls: "" };
    for (const el of document.querySelectorAll("main, .app *")) {
      if (!el.childNodes.length) continue;
      const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!hasText) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size > best.size) best = { size, cls: el.className };
    }
    return best;
  });

for (const [size, viewport] of SIZES) {
  console.log(`\n== Saved-example journey · ${size}`);
  {
    const { page, context, api, errors } = await newPage(viewport);
    await page.waitForTimeout(3200); // sample words mid-blur
    await shot(page, `${size}-01-home`);
    ok("home: headline", await page.getByText("Hear which words your students may miss.").isVisible());
    ok("home: one main button (Record)", (await page.locator(".primary").count()) === 1);
    ok("home: no sideways scroll", await noOverflow(page));
    await btn(page, "Hear an example").click();
    await btn(page, "Make it simpler").waitFor({ timeout: 15000 });
    const text = await page.locator(".board").first().innerText();
    ok("Hear an example plays the scissors sentence", /scissors/.test(text) && /drawer/.test(text));
    await page.waitForSelector(".board .word.blurred", { timeout: 10000 }).catch(() => {});
    await shot(page, `${size}-03-result-saved`);
    ok("result: count line", await page.getByText("A beginner may miss 4 words.").isVisible());
    ok("result: main button Make it simpler", await btn(page, "Make it simpler").isVisible());
    ok("saved: Play original link, no level link", (await btn(page, "Play original").count()) === 1 && (await page.getByRole("button", { name: /^Beginner/ }).count()) === 0);
    ok("result: no harder-sentence tip", (await page.getByText("Try a harder one").count()) === 0);
    const panelGap = await page.evaluate(() => {
      const b = document.querySelector(".board").getBoundingClientRect();
      const c = document.querySelector(".count").getBoundingClientRect();
      return c.top - b.bottom;
    });
    ok("result: space between panel and count line ≥ 28px", panelGap >= 28, `got ${panelGap}`);
    await btn(page, "Make it simpler").click();
    await page.locator(".hint-chip").waitFor();
    await shot(page, `${size}-04-simpler-saved`);
    const chip = await page.evaluate(() => {
      const c = document.querySelector(".hint-chip");
      return { prev: c.previousElementSibling?.textContent, text: c.textContent };
    });
    ok("simpler: hint right beside its word", /scissors/i.test(chip.prev ?? "") && /Hold up the scissors/.test(chip.text), JSON.stringify(chip));
    await btn(page, "Hear the new version").click();
    await page.locator(".drop").waitFor();
    await page.waitForTimeout(400);
    await shot(page, `${size}-05-compare-saved`);
    const counts = await page.evaluate(() => ({
      drop: document.querySelector(".drop").textContent.replace(/^Words a [a-z]+ may miss:\s*/, ""),
      before: document.querySelectorAll(".before-card .word.lost").length,
      after: document.querySelectorAll(".after-card .word.lost").length,
    }));
    ok("compare: drop uses the real numbers", counts.drop === `${counts.before} ${counts.before === 1 ? "word" : "words"} to ${counts.after}`, JSON.stringify(counts));
    const big = await largestText(page);
    ok("compare: drop is the biggest text", /drop/.test(big.cls), JSON.stringify(big));
    const [bc, ac] = [await box(page, ".before-card"), await box(page, ".after-card")];
    if (size === "phone") ok("compare: stacked on phone", ac.y >= bc.y + bc.height - 1);
    else ok("compare: side by side on laptop", Math.abs(ac.y - bc.y) < 2 && ac.x > bc.x);
    ok("compare: no Start again repeated in the screen", (await page.locator("section").getByRole("button", { name: "Start again" }).count()) === 0);
    ok("compare: one main button", (await page.locator(".primary").count()) === 1);
    await btn(page, "Another example").click();
    await page.getByText(/stomach/).first().waitFor();
    ok("Another example opens the stomach ache example", /stomach/.test(await page.locator(".board").first().innerText()));
    ok("saved journey: zero API calls", api.length === 0, api.join(","));
    ok("saved journey: no page errors", errors.length === 0, errors.join(" | "));
    ok("saved journey: no sideways scroll", await noOverflow(page));
    await page.goto(`${BASE}/about`, { waitUntil: "networkidle" });
    await shot(page, `${size}-12-about`);
    await context.close();
  }

  console.log(`\n== Live journey (fake mic, mocked services) · ${size}`);
  {
    const { page, context, errors } = await newPage(viewport);
    await mockApis(page, { transcribeDelay: 1200, fixDelay: 1200 });
    await btn(page, "Record").click();
    await page.getByText(/seconds left/).waitFor();
    await page.waitForTimeout(2600);
    await shot(page, `${size}-02-recording`);
    ok("recording: time left and Stop", (await page.getByText(/seconds left/).isVisible()) && (await btn(page, "Stop").isVisible()));
    ok("recording: sound movement shown", await page.locator(".bars").isVisible());
    await btn(page, "Stop").click();
    await page.getByText("Turning your recording into text…").waitFor();
    await shot(page, `${size}-06-working`);
    await page.locator(".board .word").first().waitFor({ timeout: 15000 });
    await page.waitForTimeout(300);
    await shot(page, `${size}-03-result-live`);
    ok("live: count line", await page.getByText(/may miss \d+ words?\./).isVisible());
    const before = { panel: await box(page, ".board"), main: await box(page, ".primary") };
    await page.getByRole("button", { name: /^Beginner/ }).click();
    await page.getByRole("dialog", { name: "Learner level" }).waitFor();
    await shot(page, `${size}-07-levels`);
    const withLevels = { panel: await box(page, ".board"), main: await box(page, ".primary") };
    ok("levels open: panel and main button stay put", same(before.panel, withLevels.panel) && same(before.main, withLevels.main));
    const level = (name) => page.locator("button.level", { hasText: name });
    await level("Elementary").click();
    await page.waitForTimeout(200);
    ok("levels: Elementary chosen", (await level("Elementary").getAttribute("aria-pressed")) === "true");
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await page.locator(".links .link-btn", { hasText: /^Elementary/ }).click();
    await level("Beginner").click();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await page.locator(".board button.word", { hasText: "grab" }).click();
    await page.getByRole("dialog", { name: /Options for grab/ }).waitFor();
    await shot(page, `${size}-08-word-options`);
    const withSheet = { panel: await box(page, ".board"), main: await box(page, ".primary") };
    ok("word options: panel and main button stay put", same(before.panel, withSheet.panel) && same(before.main, withSheet.main));
    ok("word options: name and known options", (await btn(page, "This is a name").isVisible()) && (await btn(page, "My class knows this").isVisible()));
    await page.keyboard.press("Escape");
    await btn(page, "Make it simpler").click();
    await page.getByText("Finding simpler words…").waitFor();
    await shot(page, `${size}-09-simpler-loading`);
    ok("fix loading: teacher's sentence kept on screen", /scissors/.test(await page.locator(".board").innerText()));
    await page.locator(".hint-chip").waitFor({ timeout: 15000 });
    await shot(page, `${size}-04-simpler-live`);
    ok("simpler: Say it yourself, Another idea, Write my own", (await btn(page, "Say it yourself").isVisible()) && (await btn(page, "Another idea").isVisible()) && (await btn(page, "Write my own").isVisible()));
    await btn(page, "Say it yourself").click();
    await page.getByText(/seconds left/).waitFor();
    await page.waitForTimeout(2500);
    await shot(page, `${size}-10-say-it-recording`);
    ok("say it: only the new sentence shown", /Take the scissors/.test(await page.locator(".board").innerText()) && !/drawer/.test(await page.locator("section").innerText()));
    await btn(page, "Stop").click();
    await page.locator(".drop").waitFor({ timeout: 20000 });
    await page.waitForTimeout(300);
    await shot(page, `${size}-05-compare-live`);
    const drop = (await page.locator(".drop").innerText()).replace(/^Words a [a-z]+ may miss:\s*/, "");
    ok("live compare: 4 words to 1", drop === "4 words to 1", drop);
    ok("live journey: no page errors", errors.length === 0, errors.join(" | "));

    // Back warning on a live recording.
    let dialogs = [];
    page.on("dialog", async (d) => {
      dialogs.push(d.message());
      if (dialogs.length === 1) await d.dismiss();
      else await d.accept();
    });
    await page.goBack();
    await page.waitForTimeout(500);
    ok("Back: warns before losing a live recording", /Leave this recording/.test(dialogs[0] ?? ""), dialogs.join(" | "));
    ok("Back: dismissing keeps the recording", await page.locator(".drop").isVisible());
    await page.goBack();
    await page.waitForTimeout(500);
    ok("Back: accepting returns to the first screen", await btn(page, "Record").isVisible());
    await context.close();
  }

  console.log(`\n== Errors · ${size}`);
  {
    // Mic blocked.
    const { page, context } = await newPage(viewport, {
      init: () => {
        navigator.mediaDevices.getUserMedia = () =>
          Promise.reject(new DOMException("blocked", "NotAllowedError"));
      },
    });
    await btn(page, "Record").click();
    await page.getByText(/microphone is blocked/).waitFor();
    await shot(page, `${size}-11-error-mic-blocked`);
    ok("mic blocked: message with one main button", (await page.locator(".primary").count()) === 1 && (await btn(page, "Try again").isVisible()));
    ok("mic blocked: not sent back to Home", (await page.getByText("Hear which words your students may miss.").count()) === 0);
    await context.close();
  }
  {
    // Limit reached on the server.
    const { page, context } = await newPage(viewport);
    await page.route("**/api/transcribe", (r) =>
      r.fulfill({
        status: 429,
        contentType: "application/json",
        body: JSON.stringify({ error: "Live tries are used up for now. The saved examples still work.", fallback: "saved-examples" }),
      }),
    );
    await btn(page, "Record").click();
    await page.waitForTimeout(1500);
    await btn(page, "Stop").click();
    await page.getByText(/Live tries are used up/).waitFor({ timeout: 15000 });
    await shot(page, `${size}-11-error-limit`);
    ok("limit: message with Hear an example as the main button", (await page.locator(".primary").innerText()) === "Hear an example");
    await context.close();
  }
  {
    // Fix it down.
    const { page, context } = await newPage(viewport);
    await mockApis(page, {
      fix: () => ({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Fix it isn't responding right now. Try again, or write your own simpler sentence." }) }),
    });
    await btn(page, "Record").click();
    await page.waitForTimeout(1500);
    await btn(page, "Stop").click();
    await btn(page, "Make it simpler").click({ timeout: 15000 });
    await page.getByText(/Fix it isn't responding/).waitFor();
    await shot(page, `${size}-11-error-fix-down`);
    const main = page.locator(".primary");
    ok("Fix it down: message on the same screen, Say it yourself disabled until typed", (await main.innerText()) === "Say it yourself" && (await main.isDisabled()));
    await page.locator("#own-sentence").fill("Take the scissors.");
    ok("Fix it down: typing enables Say it yourself", await main.isEnabled());
    await shot(page, `${size}-04-write-my-own`);
    await context.close();
  }
  {
    // Blocked autoplay: the browser keeps the audio context suspended.
    const { page, context } = await newPage(viewport, {
      init: () => {
        const R = window.AudioContext;
        window.AudioContext = class extends R {
          get state() {
            return window.__allowAudio ? super.state : "suspended";
          }
          resume() {
            return window.__allowAudio ? super.resume() : Promise.resolve();
          }
        };
      },
    });
    await btn(page, "Hear an example").click();
    await btn(page, "Play").waitFor({ timeout: 10000 });
    await shot(page, `${size}-11-autoplay-blocked`);
    ok("blocked autoplay: one Play button", (await page.locator(".primary").count()) === 1);
    await page.evaluate(() => (window.__allowAudio = true));
    await btn(page, "Play").click();
    await btn(page, "Make it simpler").waitFor({ timeout: 5000 });
    ok("blocked autoplay: Play starts it, then Make it simpler returns", true);
    await context.close();
  }
}

console.log("\n== Keyboard only (laptop)");
{
  const { page, context } = await newPage({ width: 1280, height: 800 });
  async function tabTo(name, max = 30) {
    for (let i = 0; i < max; i++) {
      await page.keyboard.press("Tab");
      const t = await page.evaluate(() => document.activeElement?.textContent?.trim());
      if (t === name) return true;
    }
    return false;
  }
  ok("keyboard: reach Hear an example", await tabTo("Hear an example"));
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  ok("keyboard: visible focus ring", outline !== "none", outline);
  await page.keyboard.press("Enter");
  await btn(page, "Make it simpler").waitFor();
  ok("keyboard: reach Make it simpler", await tabTo("Make it simpler"));
  await page.keyboard.press("Enter");
  ok("keyboard: reach Hear the new version", await tabTo("Hear the new version"));
  await page.keyboard.press("Enter");
  await page.locator(".drop").waitFor();
  ok("keyboard: reach Another example", await tabTo("Another example"));
  await context.close();
}
{
  const { page, context } = await newPage({ width: 1280, height: 800 });
  await mockApis(page);
  let t = "";
  for (let i = 0; i < 10 && t !== "Record"; i++) {
    await page.keyboard.press("Tab");
    t = await page.evaluate(() => document.activeElement?.textContent?.trim());
  }
  ok("keyboard: Record reachable", t === "Record", t);
  await page.keyboard.press("Enter");
  await btn(page, "Stop").waitFor();
  await page.waitForTimeout(1500);
  await btn(page, "Stop").focus();
  await page.keyboard.press("Enter");
  await btn(page, "Make it simpler").waitFor({ timeout: 15000 });
  await page.getByRole("button", { name: /^Beginner/ }).focus();
  await page.keyboard.press("Enter");
  const focused = await page.evaluate(() => document.activeElement?.textContent?.trim());
  ok("keyboard: levels menu takes focus", focused === "Beginner", focused);
  await page.keyboard.press("Escape");
  ok("keyboard: Escape closes the levels menu", (await page.getByRole("dialog").count()) === 0);
  await context.close();
}

console.log("\n== Reduced motion");
{
  const { page, context } = await newPage({ width: 390, height: 844 }, { reducedMotion: true });
  const s = await page.evaluate(() => {
    const w = document.querySelector(".sample .word.lost");
    const cs = getComputedStyle(w);
    return { anim: cs.animationName, filter: cs.filter, dur: getComputedStyle(document.querySelector(".primary")).transitionDuration };
  });
  ok("reduced motion: sample does not animate", s.anim === "none", JSON.stringify(s));
  ok("reduced motion: hard words shown blurred", /blur/.test(s.filter), JSON.stringify(s));
  ok("reduced motion: no transitions", /^0s/.test(s.dur), JSON.stringify(s));
  await context.close();
}

await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
