// One content edge: every section block on a page must share the same left
// edge. The kit centres a section whose children are all reading prose on its
// own measure (frame.css); on the tool pages the site's override keeps those
// sections on the feature column instead. This measures every page so a
// centred-reading regression shows up as a failed measurement, not as a
// visitor noticing the page lurch sideways.
import { chromium } from "playwright";

const URL = process.env.SHIPSITE_URL ?? "http://localhost:4173";
const routes = [
  "/",
  "/face-similarity-test/",
  "/what-celebrity-do-i-look-like/",
  "/who-do-i-look-like/",
  "/face-attractiveness-test/",
  "/celebrity-look-alike-generator/",
  "/how-does-celebrity-look-alike-work/",
  "/contact/",
  "/privacy/",
  "/terms/",
  "/cookies/",
];
const TOL = 8; // px a block may sit off the page's dominant content edge

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
let ok = true;
const lines = [];

for (const route of routes) {
  await page.goto(URL + route, { waitUntil: "load" });
  const res = await page.evaluate((tol) => {
    const blocks = [
      ...document.querySelectorAll(
        "main .ss-section > .ss-container, main .ss-closing > .ss-container",
      ),
    ];
    const xs = blocks.map((b) => Math.round(b.getBoundingClientRect().left));
    const counts = new Map();
    for (const x of xs) counts.set(x, (counts.get(x) ?? 0) + 1);
    // dominant edge = the x most blocks share (grouped within tol)
    let best = { x: xs[0] ?? 0, n: 0 };
    for (const [x, n] of counts) {
      const near = xs.filter((y) => Math.abs(y - x) <= tol).length;
      if (near > best.n) best = { x, n: near };
    }
    const outliers = blocks
      .map((b, i) => ({ id: b.closest(".ss-section")?.id ?? "?", x: xs[i] }))
      .filter((b) => Math.abs(b.x - best.x) > tol);
    return { edge: best.x, shared: best.n, total: xs.length, outliers };
  }, TOL);
  const passed = res.outliers.length === 0 && res.total > 0;
  if (!passed) ok = false;
  lines.push(
    `MEASURE {"name":"section left edge ${route}","ok":${passed},"value":${res.edge},"unit":"px","detail":"${res.shared}/${res.total} blocks share the edge${res.outliers.length ? "; off-edge: " + res.outliers.map((o) => `${o.id}@${o.x}`).join(", ") : ""}"}`,
  );
}

await browser.close();
console.log(lines.join("\n"));
process.exit(ok ? 0 : 1);
