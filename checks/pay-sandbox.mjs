// checks/pay-sandbox.mjs — the owner's sandbox payment campaign (cases 1-12).
// Runs against the PREVIEW worker only (test keys, test card). Production is
// only ever read (status, signed-out checkout redirect) — zero test payments
// on production (owner guardrails orq_r1a2p3hn1q / orq_r16450t95f / B14).
// Usage: node checks/pay-sandbox.mjs A|B|C|D
import { chromium } from "playwright";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const PREVIEW = process.env.PAY_SANDBOX_PREVIEW ?? "https://celebrity-look-alike-preview.dennis-donght.workers.dev";
const PROD = "https://lookalikeface.com";
const PHOTO = "public/avatars/zendaya.jpg";
const CARD = "4576 7500 0000 0110";
const DECLINE_CARD = "4000 0000 0000 0002";
const SESSION_EMAIL = "qa-buyer@lookalikeface-test.invalid";
const SID = "qa-pay-" + randomUUID().slice(0, 8);
const OUT = ".cache/pay-campaign";
mkdirSync(OUT, { recursive: true });

const R = { sid: SID, phases: {} };
const log = (...a) => console.log("[pay-campaign]", ...a);

function d1(sql) {
  const out = execFileSync(
    "npx", ["wrangler", "d1", "execute", "celebrity-look-alike-db-preview", "--env", "preview", "--remote", "--json", "--command", sql],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 120000 },
  );
  return JSON.parse(out);
}

async function j(url, opts) { const r = await fetch(url, opts); const b = await r.json().catch(() => null); return { status: r.status, body: b }; }
async function noRedirect(url, cookie) {
  const r = await fetch(url, { redirect: "manual", headers: cookie ? { cookie } : {} });
  return { status: r.status, location: r.headers.get("location") ?? "", setCookie: r.headers.get("set-cookie") ?? "" };
}

function watch(page) {
  page.on("pageerror", (e) => log("pageerror", String(e).slice(0, 120)));
}

async function dumpHosted(page, p, tag) {
  p[tag + "Url"] = page.url();
  p[tag + "Text"] = ((await page.locator("body").innerText().catch(() => "")) ?? "").replace(/\s+/g, " ").slice(0, 900);
  p[tag + "Inputs"] = await page.evaluate(() =>
    [...document.querySelectorAll("input, iframe")].map((el) =>
      `${el.tagName.toLowerCase()} type=${el.getAttribute("type") ?? ""} name=${el.getAttribute("name") ?? ""} ac=${el.getAttribute("autocomplete") ?? ""} ph=${el.getAttribute("placeholder") ?? ""}`));
  p[tag + "Buttons"] = await page.evaluate(() =>
    [...document.querySelectorAll("button, [role=button]")].map((b) => `${(b.textContent ?? "").trim().slice(0, 40)}[disabled=${b.disabled}]`).filter((s) => s.length > 2).slice(0, 25));
  await page.screenshot({ path: `${OUT}/${tag}.png`, fullPage: true });
}

// ---------- Phase A: mode record, signed-out redirects, free path ----------
async function phaseA() {
  const p = {};
  p.previewStatus = await j(`${PREVIEW}/api/pay/status`);
  p.prodStatus = await j(`${PROD}/api/pay/status`);
  p.checkoutSignedOut = await noRedirect(`${PREVIEW}/api/pay/checkout?plan=report`);
  if (p.checkoutSignedOut.location.includes("/api/auth/google/start")) {
    p.googleStart = await noRedirect(p.checkoutSignedOut.location);
    p.googleHost = p.googleStart.location.includes("accounts.google.com") ? "accounts.google.com" : p.googleStart.location;
    p.returnToPreserved = decodeURIComponent(p.checkoutSignedOut.location).includes("/api/pay/checkout");
  }
  p.prodCheckoutSignedOut = await noRedirect(`${PROD}/api/pay/checkout?plan=report`);
  p.prodCheckoutTarget = p.prodCheckoutSignedOut.location.includes("/api/auth/google/start")
    ? "login_redirect" : `status_${p.prodCheckoutSignedOut.status}`;

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  watch(page);
  try {
    await page.goto(`${PREVIEW}/`, { waitUntil: "load", timeout: 60000 });
    const signedOut = await page.evaluate(() => !document.cookie.includes("shipsite_session_hint"));
    await page.setInputFiles('input[data-tool-input="selfie"]', PHOTO);
    await page.waitForSelector('[data-capability="celebrity-match"] .ss-drop.has-photo', { timeout: 30000 });
    await page.click('[data-capability="celebrity-match"] [data-tool-primary]');
    await page.waitForFunction(() => document.querySelector('[data-capability="celebrity-match"]')?.getAttribute("data-state") === "result", null, { timeout: 120000 });
    p.freeRows = await page.locator('[data-capability="celebrity-match"] .ss-match').count();
    p.freeOutputChars = (await page.textContent('[data-capability="celebrity-match"] [data-tool-output]')).length;
    p.freeSignedOut = signedOut;
    p.shareButtons = await page.locator('[data-capability="celebrity-match"] .ss-share .ss-action-btn').count();
    await page.screenshot({ path: `${OUT}/b12-free-result.png`, fullPage: false });
  } catch (e) {
    p.freeError = String(e).slice(0, 300);
    await page.screenshot({ path: `${OUT}/b12-error.png`, fullPage: true }).catch(() => {});
  }
  await browser.close();
  return p;
}

// ---------- shared signed-in buyer context ----------
async function ensureSession(sid) {
  const now = new Date().toISOString();
  const exp = new Date(Date.now() + 30 * 864e5).toISOString();
  d1(`INSERT OR REPLACE INTO shipsite_sessions (sid, google_sub, email, name, picture, created_at, expires_at) VALUES ('${sid}', 'qa-pay-test-buyer', '${SESSION_EMAIL}', 'QA Pay Buyer', NULL, '${now}', '${exp}')`);
  log("session row inserted", sid);
}

async function buyerContext(browser, sid) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const domain = new URL(PREVIEW).host;
  await ctx.addCookies([
    { name: "shipsite_session", value: sid, domain, path: "/", secure: true },
    { name: "shipsite_session_hint", value: "1", domain, path: "/", secure: true },
  ]);
  return ctx;
}

async function startHostedCheckout(page, p) {
  await page.goto(`${PREVIEW}/pricing/`, { waitUntil: "load", timeout: 60000 });
  await page.waitForTimeout(3000);
  p.headerAfterHydration = ((await page.locator("header").first().innerText().catch(() => "")) ?? "").replace(/\s+/g, " ").slice(0, 200);
  const [nav] = await Promise.all([
    page.waitForNavigation({ timeout: 90000 }).catch(() => null),
    page.locator('a[data-shipsite-checkout][href*="plan=report"]').first().click(),
  ]);
  await page.waitForLoadState("load", { timeout: 60000 });
  p.landedUrl = page.url();
  p.landedIsHosted = /waffo\.ai/.test(p.landedUrl);
  await page.waitForTimeout(4000);
  await dumpHosted(page, p, "hosted1");
  // step 1 of the hosted cashier is contact email; continue to the card step
  const email = page.locator('input[type=email]').first();
  if (await email.count()) {
    await email.fill(SESSION_EMAIL);
    const cont = page.getByRole("button", { name: /continue/i }).first();
    if (await cont.count()) { await cont.click(); await page.waitForTimeout(5000); }
    await dumpHosted(page, p, "hosted2");
  }
  return page;
}

function field(page, kind) {
  const sels = {
    email: ['input[type=email]'],
    card: ['input[autocomplete=cc-number]', 'input[name*=card i]', 'input[placeholder*=card i]', 'input[name=cardNumber]'],
    exp: ['input[autocomplete=cc-exp]', 'input[name*=exp i]', 'input[placeholder*=MM i]'],
    cvc: ['input[autocomplete=cc-csc]', 'input[name*=cvc i]', 'input[name*=cvv i]', 'input[placeholder*=CVC i]'],
  }[kind];
  for (const s of sels) { const l = page.locator(s).first(); if (l.count()) return l; }
  return null;
}

// The sandbox cashier shows Apple/Google Pay + "Credit/Debit Card"; the card
// form only mounts after that choice is clicked.
async function chooseCreditCard(page, p, tag) {
  const hit = await frameWith(page, ['button:has-text("Credit/Debit Card")', 'button:has-text("Credit card")']);
  if (!hit) { p[`${tag}NoCardChoice`] = true; return; }
  await hit.frame.locator(hit.sel).first().click({ timeout: 10000 });
  await page.waitForTimeout(2500);
  p[`${tag}CardChosen`] = true;
}

// The Waffo cashier renders the whole step inside an iframe and only shows the
// card form once "Credit/Debit Card" is chosen, so everything here is
// frame-aware: find the frame that holds the selector, then act in it.
async function frameWith(page, sels) {
  for (const f of page.frames()) {
    for (const s of sels) {
      try { if (await f.locator(s).first().count()) return { frame: f, sel: s }; } catch {}
    }
  }
  return null;
}

async function chooseCardMethod(page, p, tag) {
  const hit = await frameWith(page, ['button:has-text("Credit/Debit Card")']);
  if (hit) { await hit.frame.locator(hit.sel).first().click({ timeout: 10000 }); p[`${tag}CardMethodClicked`] = true; }
  await page.waitForTimeout(3000);
}

async function fillCard(page, p, card, tag) {
  const hit = await frameWith(page, ['input[autocomplete=cc-number]', 'input[name*="card.pan"]']);
  if (!hit) { p[`${tag}NoCardFields`] = true; return null; }
  p[`${tag}CardFrame`] = hit.frame.url().slice(0, 80);
  const f = hit.frame;
  await f.locator(hit.sel).first().fill(card.replace(/\s/g, ""));
  const exp = await frameWith(page, ['input[autocomplete=cc-exp]', 'input[name*="card.expiry"]']);
  if (exp) await exp.frame.locator(exp.sel).first().fill("12/29");
  const cvc = await frameWith(page, ['input[autocomplete=cc-csc]', 'input[name*="card.cvv"]']);
  if (cvc) await cvc.frame.locator(cvc.sel).first().fill("123");
  const nm = await frameWith(page, ['input[autocomplete=cc-name]', 'input[name*="card.name"]']);
  if (nm) await nm.frame.locator(nm.sel).first().fill("QA Pay Buyer").catch(() => {});
  await page.screenshot({ path: `${OUT}/${tag}-card-filled.png`, fullPage: true });
  p[`${tag}CardFilled`] = true;
  return f;
}

// Clicks the pay button (it may live in the cashier frame), then waits for the
// return to the site. Records B3 evidence if the button ignores every click.
async function clickPayAndAwaitReturn(page, p, tag) {
  const attempts = ["click", "force", "enter"];
  for (const attempt of attempts) {
    let target = await frameWith(page, ['button[type=submit]', 'button:has-text("Pay")', 'button:has-text("pay")']);
    let btn = null, f = null;
    if (target) { f = target.frame; btn = f.locator(target.sel).first(); }
    if (!btn || !(await btn.count())) {
      // fall back to any visible button below the card fields in the cashier frame
      const alt = await frameWith(page, ['button:has-text("Continue")', 'button.btn', 'button[class*=pay]']);
      if (alt) { f = alt.frame; btn = f.locator(alt.sel).first(); }
    }
    if (!btn || !(await btn.count())) { p[`${tag}NoPayButton`] = true; return false; }
    p[`${tag}PayButton`] = await btn.evaluate((b) => b.outerHTML.slice(0, 200)).catch(() => "?");
    try {
      if (attempt === "click") await btn.click({ timeout: 8000 });
      else if (attempt === "force") await btn.click({ force: true, timeout: 8000 });
      else await btn.press("Enter");
    } catch (e) { p[`${tag}PayClick_${attempt}_error`] = String(e).slice(0, 150); }
    try {
      await page.waitForURL(/api\/pay\/return|checkout=/, { timeout: 30000 });
      p[`${tag}ReturnUrl`] = page.url();
      return true;
    } catch {
      // The Waffo sandbox cashier can settle the payment without navigating:
      // it swaps in a "Payment Successful" screen and the buyer's "Done" click
      // is what sends them back to /api/pay/return. Handle that path here.
      await page.waitForTimeout(2500);
      let successFrame = null;
      for (const f of page.frames()) {
        try { if (await f.locator("text=Payment Successful").first().count()) { successFrame = f; break; } } catch {}
      }
      if (successFrame) {
        p[`${tag}CashierSuccess`] = true;
        p[`${tag}CashierSuccessText`] = (await successFrame.locator("body").innerText().catch(() => "")).slice(0, 300);
        // record what "Done" actually is (B3 evidence), then click it by any tag
        const doneEls = [];
        for (const f of page.frames()) {
          try {
            const n = await f.locator("text=Done").count();
            for (let i = 0; i < Math.min(n, 5); i++) {
              doneEls.push(await f.locator("text=Done").nth(i).evaluate((el) => `${el.tagName}:${(el.outerHTML || "").slice(0, 160)}`).catch(() => "?"));
            }
          } catch {}
        }
        p[`${tag}DoneElements`] = doneEls;
        const d = await frameWith(page, ['button:has-text("Done")', 'a:has-text("Done")', ':text-is("Done")', 'text="Done"']);
        if (d) {
          try { await d.frame.locator(d.sel).first().click({ timeout: 15000 }); }
          catch (e) {
            p[`${tag}DoneClickError`] = String(e).slice(0, 150);
            try { await d.frame.locator(d.sel).first().dispatchEvent("click"); }
            catch (e2) { p[`${tag}DoneDispatchError`] = String(e2).slice(0, 150); }
          }
          try {
            await page.waitForURL(/api\/pay\/return|checkout=/, { timeout: 30000 });
            p[`${tag}ReturnUrl`] = page.url();
            return true;
          } catch { p[`${tag}DoneNoReturn`] = true; p[`${tag}AfterDoneUrl`] = page.url(); }
        } else p[`${tag}NoDoneButton`] = true;
      }
      p[`${tag}PayClick_${attempt}_noNav`] = true;
      await page.screenshot({ path: `${OUT}/${tag}-after-${attempt}.png`, fullPage: true }).catch(() => {});
    }
  }
  p[`${tag}B3Unresponsive`] = true;
  await page.screenshot({ path: `${OUT}/${tag}-unresponsive.png`, fullPage: true }).catch(() => {});
  return false;
}

// ---------- Phase B: signed-in buyer → hosted checkout render + pay ----------
async function phaseB() {
  const p = {};
  await ensureSession(SID);
  p.me = await j(`${PREVIEW}/api/auth/me`, { headers: { cookie: `shipsite_session=${SID}; shipsite_session_hint=1` } });
  const browser = await chromium.launch();
  const ctx = await buyerContext(browser, SID);
  const page = await ctx.newPage();
  watch(page);
  try {
    await startHostedCheckout(page, p);
    await chooseCreditCard(page, p, "b8");
    const filled = await fillCard(page, p, CARD, "b8");
    if (filled) {
      // B8: pay, and only trust what the SITE says after we come back.
      p.b8Paid = await clickPayAndAwaitReturn(page, p, "b8");
      p.afterPayUrl = page.url();
      p.afterPayText = ((await page.locator("body").innerText().catch(() => "")) ?? "").replace(/\s+/g, " ").slice(0, 400);
      await page.screenshot({ path: `${OUT}/b8-after-pay.png`, fullPage: true });
    }
    // wherever we ended, ask the site what it thinks the buyer owns (B8 check 1).
    // The grant can land via /api/pay/return or the signed webhook, so poll briefly.
    p.planAfterFlow = { status: 0, body: { paid: false } };
    for (let i = 0; i < 6; i++) {
      p.planAfterFlow = await j(`${PREVIEW}/api/pay/plan`, { headers: { cookie: `shipsite_session=${SID}; shipsite_session_hint=1` } });
      if (p.planAfterFlow.body && p.planAfterFlow.body.paid) break;
      await new Promise((r) => setTimeout(r, 5000));
    }
  } catch (e) {
    p.error = String(e).slice(0, 300);
    await page.screenshot({ path: `${OUT}/b-error.png`, fullPage: true }).catch(() => {});
  }
  await browser.close();
  return p;
}

// ---------- Phase C: D1 truth — orders, entitlements, persistence ----------
async function phaseC() {
  const p = {};
  // SID is random per process — reuse the session the B run created
  try { R.sid = JSON.parse(readFileSync(`${OUT}/result-B.json`, "utf8")).sid ?? R.sid; } catch {}
  p.orders = d1(`SELECT id, tier, mode, amount_usd, currency, status, buyer_email FROM shipsite_orders WHERE buyer_email='${SESSION_EMAIL}' ORDER BY created_at`);
  p.entitlements = d1(`SELECT id, order_id, tier, buyer_sid, buyer_email, granted_at FROM shipsite_entitlements`);
  p.plan = await j(`${PREVIEW}/api/pay/plan`, { headers: { cookie: `shipsite_session=${R.sid}; shipsite_session_hint=1` } });
  // B7: persistence — new session row, same buyer email (simulates sign-out,
  // sign back in): the entitlement must still answer report.
  const sid2 = R.sid + "-relogin";
  await ensureSession(sid2);
  p.planAfterRelogin = await j(`${PREVIEW}/api/pay/plan`, { headers: { cookie: `shipsite_session=${sid2}; shipsite_session_hint=1` } });
  const browser = await chromium.launch();
  const ctx = await buyerContext(browser, R.sid);
  const page = await ctx.newPage();
  try {
    await page.goto(`${PREVIEW}/pricing/`, { waitUntil: "load", timeout: 60000 });
    await page.waitForTimeout(2500);
    p.reloadHeader = ((await page.locator("header").first().innerText().catch(() => "")) ?? "").replace(/\s+/g, " ").slice(0, 200);
    p.reloadScreenshot = `${OUT}/b7-refresh.png`;
    await page.screenshot({ path: p.reloadScreenshot, fullPage: false });
  } catch (e) { p.reloadError = String(e).slice(0, 200); }
  await browser.close();
  return p;
}

// ---------- Phase D: cancel/abandon, duplicate protection, declined card ----------
async function phaseD() {
  const p = {};
  await ensureSession(R.sid);
  const browser = await chromium.launch();
  // B5: abandon mid-checkout, then retry
  {
    const ctx = await buyerContext(browser, R.sid);
    const page = await ctx.newPage();
    try {
      await page.goto(`${PREVIEW}/pricing/`, { waitUntil: "load", timeout: 60000 });
      const [nav] = await Promise.all([
        page.waitForNavigation({ timeout: 60000 }).catch(() => null),
        page.locator('a[data-shipsite-checkout][href*="plan=report"]').first().click(),
      ]);
      p.b5HostedUrl = page.url();
      p.b5AbandonedAt = new Date().toISOString();
      // close the tab mid-checkout (abandon) and start again
      await page.close();
      const page2 = await ctx.newPage();
      await page2.goto(`${PREVIEW}/pricing/`, { waitUntil: "load", timeout: 60000 });
      const [nav2] = await Promise.all([
        page2.waitForNavigation({ timeout: 60000 }).catch(() => null),
        page2.locator('a[data-shipsite-checkout][href*="plan=report"]').first().click(),
      ]);
      p.b5RetryUrl = page2.url();
      p.b5RetryIsHosted = /waffo\.ai/.test(p.b5RetryUrl);
    } catch (e) { p.b5Error = String(e).slice(0, 200); }
    await ctx.close();
  }
  // B4: double-click / repeated opens must not double-charge
  {
    const ctx = await buyerContext(browser, R.sid);
    const page = await ctx.newPage();
    try {
      await page.goto(`${PREVIEW}/pricing/`, { waitUntil: "load", timeout: 60000 });
      const link = page.locator('a[data-shipsite-checkout][href*="plan=report"]').first();
      await link.click({ clickCount: 2 }).catch(() => {});
      await page.waitForTimeout(1500);
      await link.click().catch(() => {});
      await page.waitForTimeout(3000);
      p.b4UrlAfterDoubleClick = page.url();
    } catch (e) { p.b4Error = String(e).slice(0, 200); }
    await ctx.close();
  }
  p.b4Orders = d1(`SELECT id, status, created_at FROM shipsite_orders WHERE buyer_email='${SESSION_EMAIL}' ORDER BY created_at`).length;
  // B6: a card the provider refuses → honest error, no entitlement, no paid order
  {
    const ctx = await buyerContext(browser, R.sid);
    const page = await ctx.newPage();
    try {
      await page.goto(`${PREVIEW}/pricing/`, { waitUntil: "load", timeout: 60000 });
      const [nav] = await Promise.all([
        page.waitForNavigation({ timeout: 60000 }).catch(() => null),
        page.locator('a[data-shipsite-checkout][href*="plan=report"]').first().click(),
      ]);
      await page.waitForTimeout(4000);
      await dumpHosted(page, p, "b6hosted1");
      // contact email step, then the card form inside the cashier frame
      const emailHit = await frameWith(page, ['input[type=email]']);
      if (emailHit) {
        await emailHit.frame.locator(emailHit.sel).first().fill(SESSION_EMAIL).catch(() => {});
        const cont = emailHit.frame.getByRole("button", { name: /continue/i }).first();
        if (await cont.count()) { await cont.click().catch(() => {}); await page.waitForTimeout(5000); }
      }
      await chooseCreditCard(page, p, "b6");
      const filled = await fillCard(page, p, DECLINE_CARD, "b6");
      if (filled) {
        // the provider refuses this card; we stay on the cashier and expect an
        // honest error. Do NOT wait for a site return here.
        p.b6ClickedPay = await (async () => {
          const target = await frameWith(page, ['button[type=submit]', 'button:has-text("Pay")', 'button:has-text("pay")']);
          if (!target) { p.b6NoPayButton = true; return false; }
          const btn = target.frame.locator(target.sel).first();
          p.b6PayButton = await btn.evaluate((b) => b.outerHTML.slice(0, 200)).catch(() => "?");
          try { await btn.click({ timeout: 8000 }); return true; }
          catch { try { await btn.click({ force: true, timeout: 8000 }); return true; } catch (e) { p.b6PayClickError = String(e).slice(0, 150); return false; } }
        })();
        await page.waitForTimeout(15000);
        await dumpHosted(page, p, "b6afterPay");
        p.b6ErrorText = await (async () => {
          // look for a visible error/validation message in any frame
          for (const f of page.frames()) {
            try {
              const hit = await frameWith(page, ['[class*=error i]', '[role=alert]', '[class*=invalid i]']);
              if (hit) {
                const t = await hit.frame.locator(hit.sel).first().innerText().catch(() => "");
                if (t.trim()) return t.trim().slice(0, 300);
              }
            } catch {}
            break;
          }
          return null;
        })();
        await page.screenshot({ path: `${OUT}/b6-after-pay.png`, fullPage: true }).catch(() => {});
      } else { p.b6NoCardFields = true; }
    } catch (e) { p.b6Error = String(e).slice(0, 200); }
    await ctx.close();
  }
  p.b6OrdersAfter = d1(`SELECT id, status FROM shipsite_orders WHERE buyer_email='${SESSION_EMAIL}' ORDER BY created_at`);
  p.b6Entitlements = d1(`SELECT id FROM shipsite_entitlements`);
  p.planEnd = await j(`${PREVIEW}/api/pay/plan`, { headers: { cookie: `shipsite_session=${R.sid}; shipsite_session_hint=1` } });
  await browser.close();
  return p;
}

const phase = process.argv[2] ?? "A";
R.phases[phase] = phase === "A" ? await phaseA() : phase === "B" ? await phaseB() : phase === "C" ? await phaseC() : phase === "D" ? await phaseD() : null;
writeFileSync(`${OUT}/result-${phase}.json`, JSON.stringify(R, null, 2));
console.log(JSON.stringify(R, null, 2));
