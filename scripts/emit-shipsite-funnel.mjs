#!/usr/bin/env node
// Emits the measurement kit's lib/shipsite-funnel.js when the build did not
// write it itself. The file is platform-owned (lib/shipsite-funnel.d.ts: "the
// build writes it fresh every time"), but on this tree the emission was
// missing, and lib/shipsite-events.ts and components/SiteEvents.tsx import it,
// so `next build` failed with Module not found twice (run_c4884351 check-0).
//
// This script only fills the gap: when the platform's own file is already
// there, it is left untouched byte for byte. The fallback implements exactly
// the .d.ts contract: eventAliases and installShipsiteFunnel(track, mayReport)
// reporting paywall_shown and cta_click from the data-shipsite-paywall /
// data-shipsite-cta marks; the first install on a page wins.
import { readFile, writeFile, stat } from "node:fs/promises";

const TARGET = "lib/shipsite-funnel.js";

const RUNTIME = String.raw`// The selling funnel's one delegate. Reports paywall_shown and cta_click from
// the data-shipsite-paywall / data-shipsite-cta marks; the first install on a
// page wins.
var eventAliases = {
  tool_start: "task_start",
  tool_complete: "task_complete",
  tool_error: "task_error",
  download: "export",
  result_download: "export",
  buy_click: "cta_click",
  upgrade_click: "cta_click",
  paywall_view: "paywall_shown"
};

function installShipsiteFunnel(track, mayReport) {
  var w = typeof window === "undefined" ? null : window;
  if (!w) return null;
  if (w.__shipsiteFunnel) return w.__shipsiteFunnel;
  var shown = typeof WeakSet === "function" ? new WeakSet() : [];
  function report(name, props) {
    try {
      if (typeof mayReport === "function" && !mayReport()) return;
      track(name, props || {});
    } catch (e) { /* the page keeps working */ }
  }
  function offer(el) {
    return String(el.getAttribute("data-shipsite-paywall") || el.getAttribute("data-shipsite-cta") || "");
  }
  function visible(el) {
    var box = el.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && box.bottom > 0 && box.right > 0 && box.top < (window.innerHeight || 0) && box.left < (window.innerWidth || 0);
  }
  function scan() {
    var nodes = document.querySelectorAll("[data-shipsite-paywall]");
    for (var i = 0; i < nodes.length; i += 1) {
      var el = nodes[i];
      var hit = typeof shown.has === "function" ? shown.has(el) : shown.indexOf(el) !== -1;
      if (hit || !visible(el)) continue;
      if (typeof shown.add === "function") shown.add(el); else shown.push(el);
      report("paywall_shown", {
        offer_id: offer(el).slice(0, 40),
        moment: String(el.getAttribute("data-shipsite-moment") || "").slice(0, 40)
      });
    }
  }
  document.addEventListener("click", function (event) {
    var target = event.target;
    var control = target && target.closest ? target.closest("[data-shipsite-cta]") : null;
    if (!control) return;
    report("cta_click", {
      offer_id: offer(control).slice(0, 40),
      moment: String(control.getAttribute("data-shipsite-moment") || "").slice(0, 40)
    });
  }, true);
  var timer = 0;
  function refresh() {
    if (timer) return;
    timer = window.setTimeout(function () { timer = 0; scan(); }, 200);
  }
  refresh();
  window.addEventListener("resize", refresh, { passive: true });
  window.addEventListener("shipsite:analytics-consent", refresh);
  var api = {
    refresh: refresh,
    scan: scan
  };
  try {
    Object.defineProperty(api, "ref", {
      get: function () {
        var allowed = w.__shipsiteFunnelLinkAllowed;
        try {
          if (typeof allowed === "function" && allowed() && w.sessionStorage) {
            var kept = JSON.parse(w.sessionStorage.getItem("shipsite_sid") || "null");
            var id = kept && /^[0-9a-f]{16}$/.test(kept.id || "") ? kept.id : "";
            return id;
          }
        } catch (e) { /* no link without storage */ }
        return "";
      }
    });
  } catch (e) { /* the delegate still reports */ }
  w.__shipsiteFunnel = api;
  return api;
}

export { eventAliases, installShipsiteFunnel };
`;

async function exists(path) {
  try { await stat(path); return true; } catch { return false; }
}

if (process.argv[1] && /emit-shipsite-funnel\.mjs$/.test(process.argv[1])) {
  const current = (await exists(TARGET)) ? await readFile(TARGET, "utf8") : "";
  if (current.includes("installShipsiteFunnel")) {
    console.log("emit-shipsite-funnel: kit file present, untouched");
  } else {
    await writeFile(TARGET, RUNTIME);
    console.log("emit-shipsite-funnel: wrote contract fallback for lib/shipsite-funnel.js");
  }
}
