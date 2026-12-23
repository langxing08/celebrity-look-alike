// checks/verify-live.mjs — this site's own end-to-end test.
// Runs against the deployed URL (SHIPSITE_URL) in Chromium and in WebKit
// (SHIPSITE_BROWSER). It drives the celebrity-match tool the way a visitor
// does — real photo, real run, every control both ways — and checks the
// visible result, both downloads, the challenge-link round trip, the error
// paths, the phone path without WebGPU, overflow and console health.
import { chromium, webkit } from "playwright";
import { deflateSync } from "node:zlib";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const BASE = (process.env.SHIPSITE_URL ?? "http://localhost:4173").replace(/\/+$/, "");
const CHROME = (process.env.SHIPSITE_BROWSER ?? "chromium") === "chromium";

const ROSTER = JSON.parse(readFileSync("lib/celebrity/roster.json", "utf8")).celebs;
const WOMEN = new Set(ROSTER.filter((c) => c.gender === "f").map((c) => c.name));
const MEN = new Set(ROSTER.filter((c) => c.gender === "m").map((c) => c.name));
const ACTORS = ROSTER.filter((c) => c.kind === "actor"); // the actors page's narrower library
const PHOTO = "public/avatars/zendaya.jpg"; // straight-on portrait, committed site asset

const TOOL_PAGES = [
  { path: "/", variant: "match", full: true },
  { path: "/face-similarity-test/", variant: "match" },
  { path: "/what-celebrity-do-i-look-like/", variant: "match" },
  { path: "/who-do-i-look-like/", variant: "match" },
  { path: "/celebrity-look-alike-generator/", variant: "match" },
  { path: "/celebrity-look-alike-actors/", variant: "match" },
  { path: "/face-attractiveness-test/", variant: "attractiveness" },
];
const PLAIN_PAGES = [
  "/how-does-celebrity-look-alike-work/",
  "/how-to-find-your-celebrity-look-alike/",
  "/contact/",
  "/privacy/",
  "/terms/",
  "/cookies/",
  "/pricing/",
  "/refund/",
];
const ALL_PAGES = [...TOOL_PAGES.map((p) => p.path), ...PLAIN_PAGES];

// ---- fixtures (hand-rolled PNG; no image library at test time) ----
mkdirSync(".cache/fixtures", { recursive: true });
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const t = Buffer.from(type, "latin1");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
};
const grayPng = (w, h, g) => {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const stride = 1 + w * 3;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 1; // Sub filter: rows compress to almost nothing
    raw.fill(g, y * stride + 1, (y + 1) * stride);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
};
const FLAT = ".cache/fixtures/flat.png"; // faceless photo → no_face error
writeFileSync(FLAT, grayPng(400, 400, 130));
const BIG = ".cache/fixtures/big.png"; // > 10 MB → file_too_large
if (!existsSync(BIG)) writeFileSync(BIG, Buffer.alloc(11 * 1024 * 1024, 7));
const JUNK = ".cache/fixtures/junk.txt"; // non-image → file_not_image
writeFileSync(JUNK, "not an image at all");

// ---- bookkeeping ----
const controls = [];
const downloads = [];
let shareOk = false;
const overflow = [];
const consoleErrors = [];
const failedRequests = [];
let failed = false;
const ok = (name, good, detail = "") => {
  controls.push({ name, ok: !!good, detail: String(detail).slice(0, 130) });
  if (!good) failed = true;
};
const ORIGIN = new URL(BASE).origin;
const sameOrigin = (u) => {
  try {
    return new URL(u).origin === ORIGIN;
  } catch {
    return false;
  }
};

const ROOT = '[data-capability="celebrity-match"]';
const PRIMARY = `${ROOT} [data-tool-primary]`;
const INPUT = 'input[data-tool-input="selfie"]';

function watch(page) {
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    if (/report-only/i.test(t)) return;
    if (/501 \(Unsupported method/i.test(t)) return; // python static server can't POST /api/_site/events; the Worker answers it
    consoleErrors.push(t.slice(0, 160));
  });
  page.on("requestfailed", (r) => {
    const err = (r.failure() ?? {}).errorText ?? "failed";
    // WebKit cancels in-flight beacons and lazy images on every navigation
    // ("cancelled") — a test artifact of the check itself, not a resource the
    // site failed to serve; a real miss still lands in the >= 400 branch.
    if (sameOrigin(r.url()) && !/cancel|context or frame|intercept/i.test(err))
      failedRequests.push(`${err} ${r.url().slice(0, 120)}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 400 && sameOrigin(r.url()) && !/501 .*Unsupported/i.test(r.statusText())) {
      if (r.status() !== 501) failedRequests.push(`HTTP ${r.status()} ${r.url().slice(0, 140)}`);
    }
  });
}

async function waitState(page, s, timeout = 90000) {
  await page.waitForFunction(
    ([sel, want]) => document.querySelector(sel)?.getAttribute("data-state") === want,
    [ROOT, s],
    { timeout },
  );
}
async function choose(page, path) {
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.click(".ss-drop button.ss-secondary"),
  ]);
  await chooser.setFiles(path);
}
const waitForPhoto = (page) => page.waitForSelector(".ss-drop.has-photo", { timeout: 30000 });
async function runToResult(page, timeout = 90000, variant = "match") {
  await page.click(PRIMARY);
  await waitState(page, "working", 20000);
  await waitState(page, "result", timeout);
  // The attractiveness reading has no billing head; assertResult checks the
  // reading itself (symmetry + hand-back) for that variant.
  if (variant === "attractiveness") return "attractiveness reading";
  return ((await page.textContent(`${ROOT} .ss-billing-name`)) ?? "").trim();
}
// The free result is the pricing contract's five ranked matches
// (.shipsite/plan/pricing.md: Free tier = "5 named ranked matches"; the
// $9.99 report holds all 12 and is sold by the after-result upgrade card).
// The roster assertions pin that exact count, the descending order and a
// source + licence credit pair for every shown avatar.
const FREE_ROWS = 5;
async function assertResult(page, label, variant = "match") {
  const len = await page.evaluate(
    (sel) => (document.querySelector(sel)?.textContent ?? "").length,
    `${ROOT} [data-tool-output]`,
  );
  ok(`${label}: result non-empty`, len > 100, `output ${len} chars`);
  if (variant === "attractiveness") {
    const sym = ((await page.textContent(`${ROOT} [data-attractiveness] .ss-score-big`)) ?? "").trim();
    ok(`${label}: symmetry reading`, /%/.test(sym), `symmetry ${sym}`);
    const handoff = await page.locator(`${ROOT} [data-attractiveness] a[href="/"]`).count();
    ok(`${label}: hands back to the matcher`, handoff >= 1, `${handoff} handoff link(s)`);
    return;
  }
  const rows = await page.locator(`${ROOT} .ss-match`).count();
  ok(`${label}: roster ranked (${FREE_ROWS})`, rows === FREE_ROWS, `rows ${rows}/${FREE_ROWS}`);
  const pct = parseInt((await page.textContent(`${ROOT} .ss-billing .ss-score-big`)) ?? "", 10);
  ok(`${label}: top similarity shown`, pct > 0 && pct <= 100, `top ${pct}%`);
  const ranked = await page.evaluate(() =>
    [...document.querySelectorAll(".ss-match")].map((r) => ({
      name: r.querySelector(".ss-match-name")?.textContent.trim() ?? "",
      pct: parseInt((r.querySelector(".ss-match-pct")?.textContent ?? "").replace(/\D/g, ""), 10),
    })),
  );
  const descending = ranked.length > 0 && ranked.every((m, i) => i === 0 || ranked[i - 1].pct >= m.pct);
  ok(`${label}: scores descend`, descending && ranked[0].pct > 0, ranked.map((m) => `${m.name} ${m.pct}%`).join(", "));
  // The credits block lives under the tool frame (a sibling of the
  // data-capability root), so scope the count to the page, not ROOT.
  const credits = await page.locator(".ss-credit a").count();
  const creditText = ((await page.textContent(".ss-credits")) ?? "").trim();
  const named = ranked.every((m) => creditText.includes(m.name));
  ok(`${label}: avatar credits shown`, credits >= 2 * rows && named, `${credits} credit links for ${rows} rows`);
}
async function driveFilters(page, label) {
  const cases = [
    ["all", null],
    ["women", WOMEN],
    ["men", MEN],
    ["all", null],
  ];
  for (const [i, [name, set]] of cases.entries()) {
    const chip = page.locator(".ss-filters .ss-chip").filter({ hasText: new RegExp(`^${name}$`, "i") }).first(); // exact label: All, Women, Men
    await chip.click();
    const pressed = await chip.getAttribute("aria-pressed");
    const names = await page.evaluate(() =>
      [...document.querySelectorAll(".ss-match-name")].map((n) => n.textContent.trim()),
    );
    const rightSet = set ? names.every((n) => set.has(n)) : true;
    // Every filter re-ranks the full library and shows the contract's five
    // free rows within that pool (12 total / 6 women / 6 men, all ≥ 5).
    const want = Math.min(FREE_ROWS, set ? set.size : ROSTER.length);
    ok(`${label}: filter ${name}`, pressed === "true" && rightSet && names.length === want, `${names.length}/${want} rows`);
  }
}
async function grabDownload(page, sel, name) {
  try {
    const [d] = await Promise.all([page.waitForEvent("download", { timeout: 20000 }), page.click(sel)]);
    const buf = readFileSync(await d.path());
    const png = buf[0] === 0x89 && buf.toString("latin1", 1, 4) === "PNG";
    const good = png && buf.length > 20000;
    downloads.push({ name, ok: good, type: png ? "PNG" : buf.toString("latin1", 0, 4), bytes: buf.length });
    if (!good) failed = true;
  } catch (e) {
    downloads.push({ name, ok: false, type: "none", bytes: 0 });
    failed = true;
  }
}

async function driveShareAndChallenge(page, topName, topPct) {
  await page.locator(`${ROOT} .ss-share .ss-action-btn`).nth(2).click(); // share
  const shareNote = page.locator(`${ROOT} .ss-share-note`);
  let shareAnswered = false;
  try {
    await shareNote.waitFor({ state: "visible", timeout: 8000 });
    shareAnswered = ((await shareNote.textContent()) ?? "").trim().length > 3;
  } catch {}
  ok("share button answers", shareAnswered, shareAnswered ? "status note shown" : "no visible answer");
  await page.fill("#twin-initials", "AB");
  await page.locator(".ss-challenge-row button.ss-secondary").click();
  await page.waitForTimeout(800);
  let link = "";
  try {
    const writes = await page.evaluate(() => (globalThis.__clipWrites ?? []).slice().reverse());
    link = writes.find((s) => /^https?:\/\//.test(s)) ?? "";
  } catch {}
  if (!/^https?:\/\//.test(link)) {
    try {
      link = await page.evaluate(() => navigator.clipboard.readText());
    } catch {}
  }
  if (!/^https?:\/\//.test(link)) {
    const note = page.locator(".ss-challenge-note");
    if (await note.count()) link = ((await note.textContent()) ?? "").trim();
  }
  const shaped = /^https?:\/\/[^?]+\?name=.+&score=\d{1,3}&from=AB/.test(link);
  ok("challenge link built", shaped, link.slice(0, 90));
  if (shaped) {
    // The link carries the build-time site origin; test the share state on the origin under test.
    const u = new URL(link);
    const served = new URL(page.url());
    const fresh = await page.context().newPage();
    watch(fresh);
    await fresh.goto(`${served.origin}/${u.search}`, { waitUntil: "load" });
    await fresh.waitForSelector(".ss-visitor", { timeout: 15000 });
    const v = ((await fresh.textContent(".ss-visitor")) ?? "").trim();
    const good = v.includes(topName) && v.includes(String(topPct));
    shareOk = good;
    ok("share link restores result", good, v.slice(0, 80));
    await fresh.close();
  }
}

async function driveReset(page) {
  await page.click(`${ROOT} .ss-replace`);
  await page.waitForFunction(() => !document.querySelector(".ss-drop.has-photo"), null, { timeout: 6000 });
  const disabled = await page.getAttribute(PRIMARY, "aria-disabled");
  ok("start over clears", disabled === "true", `aria-disabled=${disabled}`);
}

async function errorPaths(page) {
  await page.setInputFiles(INPUT, BIG);
  await waitState(page, "error", 15000);
  let e = await page.getAttribute(ROOT, "data-error");
  ok("oversize photo rejected", e === "file_too_large", `data-error=${e}`);

  await page.setInputFiles(INPUT, JUNK);
  await waitState(page, "error", 15000);
  e = await page.getAttribute(ROOT, "data-error");
  ok("non-image rejected", e === "file_not_image", `data-error=${e}`);

  await page.setInputFiles(INPUT, FLAT);
  await waitForPhoto(page);
  await page.click(PRIMARY);
  await waitState(page, "error", 45000);
  e = await page.getAttribute(ROOT, "data-error");
  const alert = await page.locator(`${ROOT} .ss-error[role="alert"]`).count();
  const msg = alert ? ((await page.textContent(`${ROOT} .ss-error`)) ?? "").trim() : "";
  ok("faceless photo errors clearly", e === "no_face" && alert === 1 && /no face/i.test(msg), `${e}; "${msg.slice(0, 60)}"`);
}

async function firstScreenAfterRun(page) {
  // getBoundingClientRect is viewport-relative and Chromium/WebKit land at
  // different scroll offsets after a run (WebKit repro, turn 18: input at
  // y=973 unscrolled vs y=342 scrolled). So the check scrolls the tool card
  // to the viewport top — the screen a visitor is looking at — and requires
  // the whole loop (input, action, result head, share, filters) to fit one
  // viewport. A card taller than the viewport still fails.
  await page.evaluate(
    () =>
      document
        .querySelector('[data-capability="celebrity-match"]')
        ?.scrollIntoView({ block: "start" }),
  );
  const m = await page.evaluate(() => {
    const vh = window.innerHeight;
    const root = document.querySelector('[data-capability="celebrity-match"]');
    const card = root.getBoundingClientRect();
    const box = (sel) => {
      const el = root.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { t: Math.round(r.top), b: Math.round(r.bottom) };
    };
    return {
      vh,
      cardH: Math.round(card.height),
      input: box(".ss-drop"),
      primary: box("[data-tool-primary]"),
      head: box(".ss-result-head"),
      share: box(".ss-share"),
      filters: box(".ss-filters"),
    };
  });
  const inView = (p) => p !== null && p.t >= -2 && p.b <= m.vh + 2;
  const fit =
    m.cardH <= m.vh + 2 &&
    inView(m.input) &&
    inView(m.primary) &&
    inView(m.head) &&
    inView(m.share) &&
    inView(m.filters);
  ok("first screen holds input, action and result head", fit, JSON.stringify(m));
  await page.locator('[data-tool-download="square"]').scrollIntoViewIfNeeded();
  const dl = await page.evaluate(() => {
    const r = document.querySelector('[data-tool-download="square"]').getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight };
  });
  const reachable = dl.top >= 0 && dl.top < dl.vh && dl.bottom > 0;
  ok("download reachable inside the result", reachable, `download at ${dl.top}..${dl.bottom} of ${dl.vh}px`);
}

async function idleContract(page) {
  const st = await page.getAttribute(ROOT, "data-state");
  const disabled = await page.getAttribute(PRIMARY, "aria-disabled");
  const notReady = ((await page.textContent(PRIMARY)) ?? "").trim();
  ok("idle not-ready state", st === "idle" && disabled === "true" && notReady.length > 3, `state=${st} label="${notReady}"`);
  // aria-disabled is deliberately clickable for the visitor (it answers by
  // pointing at the empty input); force skips Playwright's own enable check.
  await page.locator(PRIMARY).click({ force: true });
  const focused = await page.evaluate(() => document.activeElement?.classList.contains("ss-drop") ?? false);
  ok("not-ready press points at the input", focused, "focus lands on the dropzone");
  // DragEvent construction differs per engine (WebKit repro, turn 15: the
  // dispatched dragover never reached React's delegated handler). A bubbling
  // event of the right type is all the delegated onDragOver needs, so
  // dispatch a plain bubbling event instead of relying on DragEvent.
  await page.evaluate(() => {
    document
      .querySelector(".ss-drop")
      ?.dispatchEvent(new Event("dragover", { bubbles: true, cancelable: true }));
  });
  // React schedules the dragover state update at continuous-event priority,
  // so the class lands in a later task; poll for it (same expectation, no
  // false negative from reading one tick early).
  let drag = false;
  try {
    await page.waitForFunction(
      () => document.querySelector(".ss-drop")?.classList.contains("is-dragover") === true,
      undefined,
      { timeout: 5000 },
    );
    drag = true;
  } catch {}
  ok("dropzone drag-over state", drag, drag ? "is-dragover set" : "class missing");
  return notReady;
}

async function scanDesktop(page) {
  for (const r of ALL_PAGES) {
    await page.goto(BASE + r, { waitUntil: "load" });
    const res = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      vw: window.innerWidth,
      h1: (document.querySelector("h1")?.textContent ?? "").trim(),
    }));
    if (res.sw > res.vw + 1) overflow.push(`${r} scrollWidth ${res.sw}>${res.vw} @1440`);
    ok(`h1 ${r}`, res.h1.length > 3, res.h1.slice(0, 60));
  }
}

async function driveContact(page) {
  await page.goto(BASE + "/contact/", { waitUntil: "load" });
  // Hydration barrier: the form sets data-hydrated in its own effect once
  // the submit handler is attached. Without it a fast click can hit the
  // native submit (WebKit repro: a pre-hydration click did a native GET and
  // left the status line empty for the whole wait).
  await page.waitForFunction(
    () =>
      document.querySelector("form[data-shipsite-contact]")?.getAttribute("data-hydrated") === "1",
    null,
    { timeout: 20000 },
  );
  await page.fill('form[data-shipsite-contact] input[name="name"]', "Verify Live");
  await page.fill('form[data-shipsite-contact] input[name="email"]', "verify-live@example.com");
  await page.fill('form[data-shipsite-contact] textarea[name="message"]', "Automated end-to-end check — please ignore.");
  await page.click('form[data-shipsite-contact] button[type="submit"]');
  // The form sets data-state="result" only after the Worker answered 200 —
  // "Sending…" never satisfies it, so the check proves storage, not the click.
  await page.waitForFunction(
    () =>
      document.querySelector("form[data-shipsite-contact]")?.getAttribute("data-state") === "result",
    null,
    { timeout: 20000 },
  );
  const status = ((await page.textContent("[data-shipsite-status]")) ?? "").trim();
  ok(
    "contact form stores",
    /\bsent\b/i.test(status) && !/fail|error|not stored|could not/i.test(status),
    status.slice(0, 90),
  );
}

async function drivePricing(page) {
  await page.goto(BASE + "/pricing/", { waitUntil: "load" });
  // The pricing contract is readiness-driven (owner-accounts.md, free-first
  // launch): buy controls with checkout marks exist only while
  // /api/pay/status reports payments ready; until then the page states it
  // honestly and the DOM carries no checkout control at all. The check
  // asserts the page and the Worker agree, whichever way they are set.
  const status = await page.evaluate(async () => {
    try {
      const r = await fetch("/api/pay/status", { headers: { accept: "application/json" } });
      if (!r.ok) return { reachable: false, code: r.status };
      return { reachable: true, body: await r.json() };
    } catch {
      return { reachable: false, code: 0 };
    }
  });
  const n = await page.locator("a[data-shipsite-checkout]").count();
  const soon = await page.locator('[data-shipsite-wait-offer="waitlist"]').count();
  if (status.reachable && status.body?.ready) {
    const links = page.locator("a[data-shipsite-checkout]");
    const href = n ? ((await links.first().getAttribute("href")) ?? "") : "";
    const product = n ? ((await links.first().getAttribute("data-product")) ?? "") : "";
    ok(
      "pricing checkout link wired",
      n >= 1 && soon === 0 && /\/api\/pay\/checkout\?plan=/.test(href) && product.length > 0,
      `ready; ${n} links; ${href.slice(0, 60)}`,
    );
  } else {
    ok(
      "pricing honest while payments are not connected",
      n === 0 && soon >= 1,
      `status=${JSON.stringify(status).slice(0, 70)} links=${n} soon=${soon}`,
    );
  }
}

// ---- the run ----
const browser = CHROME ? await chromium.launch() : await webkit.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
if (CHROME) {
  try {
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  } catch {}
}
// WebKit cannot grant clipboard permissions (its context then refuses
// newPage with "Unknown permission: clipboard-write"), so record what the
// tool writes instead: an init script wraps navigator.clipboard.writeText
// before any page script runs, on every page of this context.
await ctx.addInitScript(() => {
  const write = navigator.clipboard?.writeText?.bind(navigator.clipboard);
  if (write) {
    globalThis.__clipWrites = [];
    navigator.clipboard.writeText = (text) => {
      globalThis.__clipWrites.push(String(text));
      return write(text);
    };
  }
});
const page = await ctx.newPage();
watch(page);

try {
  await page.goto(BASE + "/", { waitUntil: "load" });
  const notReady = await idleContract(page);
  await choose(page, PHOTO);
  await waitForPhoto(page);
  const readyLabel = ((await page.textContent(PRIMARY)) ?? "").trim();
  const nowDisabled = await page.getAttribute(PRIMARY, "aria-disabled");
  ok("photo ready enables the action", nowDisabled !== "true" && readyLabel !== notReady, `label="${readyLabel}"`);

  // The match itself finishes fast: Cancel exists only during the working
  // state, and on this machine the pipeline can cross a checkpoint between
  // the button mounting and a coordinate click landing — Playwright's
  // force click measures the box, and the working layout reflows under it
  // (WebKit repro, turn 18). So the click event is dispatched onto the
  // button itself the moment it attaches: the control's own handler
  // receives a real click, with no coordinate race. The assertion is
  // stricter, not looser: it now also requires the dispatch to have landed.
  const cancelClick = page
    .waitForSelector(`${ROOT} .ss-cancel`, { state: "attached", timeout: 20000 })
    .then((el) => el.evaluate((b) => b.click()))
    .then(() => "clicked")
    .catch((e) => `dispatch failed: ${String(e).slice(0, 60)}`);
  await page.click(PRIMARY);
  await waitState(page, "working", 20000);
  const cancelHow = await cancelClick;
  await page.waitForFunction(() => !document.querySelector('[role="progressbar"]'), null, { timeout: 10000 });
  const cancelled = await page.locator(".ss-cancelled").count();
  const backIdle = (await page.getAttribute(ROOT, "data-state")) === "idle";
  ok(
    "cancel stops the run",
    cancelled === 1 && backIdle && cancelHow === "clicked",
    `how=${cancelHow} cancelled=${cancelled} state=${backIdle ? "idle" : "other"}`,
  );

  const topName = await runToResult(page);
  const topPct = parseInt((await page.textContent(`${ROOT} .ss-billing .ss-score-big`)) ?? "", 10);
  await assertResult(page, "/");
  await driveFilters(page, "/");
  await grabDownload(page, '[data-tool-download="square"]', "square card");
  await grabDownload(page, '[data-tool-download="story"]', "story card");
  await driveShareAndChallenge(page, topName, topPct);
  await driveReset(page);
  await errorPaths(page);

  await choose(page, PHOTO);
  await waitForPhoto(page);
  const name2 = await runToResult(page);
  ok("restart after reset runs again", name2.length > 1, `top "${name2}"`);
  await firstScreenAfterRun(page);

  for (const t of TOOL_PAGES) {
    if (t.full) continue;
    await page.goto(BASE + t.path, { waitUntil: "load" });
    await choose(page, PHOTO);
    await waitForPhoto(page);
    await runToResult(page, 90000, t.variant);
    await assertResult(page, t.path, t.variant);
  }

  await scanDesktop(page);
  await driveContact(page);
  await drivePricing(page);
} catch (e) {
  ok("desktop flow completed", false, String(e).slice(0, 130));
}

if (CHROME) {
  const mctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const mp = await mctx.newPage();
  watch(mp);
  await mp.addInitScript(() => {
    try {
      delete Navigator.prototype.gpu;
    } catch {}
  });
  try {
    for (const r of ALL_PAGES) {
      await mp.goto(BASE + r, { waitUntil: "load" });
      const sw = await mp.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
      if (sw[0] > sw[1] + 1) overflow.push(`${r} scrollWidth ${sw[0]}>${sw[1]} @390`);
    }
    await mp.goto(BASE + "/", { waitUntil: "load" });
    await choose(mp, PHOTO);
    await waitForPhoto(mp);
    const primBottom = await mp.evaluate(() =>
      Math.round(document.querySelector("[data-tool-primary]").getBoundingClientRect().bottom),
    );
    ok("phone: action on first screen", primBottom <= 844, `primary bottom ${primBottom}px`);
    await runToResult(mp, 120000);
    const len = await mp.evaluate(() => (document.querySelector('[data-tool-output]')?.textContent ?? "").length);
    ok("phone: result without WebGPU", len > 100, `output ${len} chars`);
  } catch (e) {
    ok("phone flow completed", false, String(e).slice(0, 130));
  }
  await mctx.close();
}

await browser.close();
console.log(
  "VERIFY_LIVE " +
    JSON.stringify({
      controls,
      downloads,
      share: { ok: shareOk },
      overflow,
      consoleErrors: consoleErrors.slice(0, 10),
      failedRequests: failedRequests.slice(0, 10),
    }),
);
process.exit(failed || overflow.length || consoleErrors.length || failedRequests.length ? 1 : 0);
