// CSP script-src (CSP_SCRIPT_SRC wrangler var):
//   unset / anything else -> no script-src of either kind (the default). The
//                            enforced header still carries base-uri,
//                            object-src, frame-src, frame-ancestors and
//                            form-action on every response.
//   "enforce"             -> script-src joins the enforced header, by an
//                            explicit per-site decision.
// The default used to be Content-Security-Policy-Report-Only with no report
// endpoint: it enforced nothing, reported nowhere, and every browser logged a
// console error about it on every page, which the QA tester reported as the
// site's defect (Mashup Creator run_0a7bd2d5-2e9-infra-qa, 2026-11-14).
// Enforcing by default is not safe yet: the sites' ad and analytics tags load
// scripts the allowlist cannot foresee, and a blocked script is a broken tool
// or lost revenue that nothing on the page reports.
// The enforce allowlist comes from dist/__shipsite/csp.json (written by the
// postbuild generate-csp-manifest.mjs): per-route sha256 hashes for inline
// scripts plus the sanctioned external script hosts, with 'wasm-unsafe-eval'
// and blob: for the in-browser tools (WebAssembly decoders, blob-URL workers
// and audio worklets). A missing manifest or an unmapped route fails open: no
// script-src is sent for that response, with a console note so the gap is
// observable.
import { handleContact, handleEvents } from "./backend/forms.mjs";
import {
  handlePayStatus,
  handlePayPlan,
  handlePayCheckout,
  handlePayReturn,
  handlePayWebhook,
  handleReportUse,
} from "./backend/commerce.mjs";
import {
  handleGoogleStart,
  handleGoogleCallback,
  handleAuthMe,
  handleAuthLogout,
} from "./backend/auth.mjs";
import { handlePayPortal } from "./backend/entitlements.mjs";

const cspManifestCache = new WeakMap();

// The site's analytics report through its own Content-Security-Policy. A
// feature that reaches another host (sign-in, payments, a model download)
// adds that host to the header's connect-src or script-src; the measurement
// hosts stay beside it, whatever else the header names. Pitch Changer
// (2026-12-10): the build that turned sign-in on wrote `connect-src 'self'`
// plus Google's sign-in hosts, and every GA4 and Plausible hit was refused
// while the page still carried both tags. withMeasurementHosts runs on the
// final header, so the header can grow anywhere above it. A directive the
// header leaves out allows everything already; with default-src only, the
// directive is spelled out from it. Must stay a superset of what
// shared/measurement-csp.ts reads on the live page.
const MEASUREMENT_SCRIPT_HOSTS = [
  "https://www.googletagmanager.com", "https://*.googletagmanager.com",
  "https://www.google-analytics.com", "https://*.google-analytics.com",
  "https://www.clarity.ms", "https://*.clarity.ms",
  "https://static.cloudflareinsights.com",
  "https://plausible.io",
];
const MEASUREMENT_CONNECT_HOSTS = [
  ...MEASUREMENT_SCRIPT_HOSTS,
  "https://*.analytics.google.com", "https://www.google.com",
  "https://cloudflareinsights.com",
];

/** `policy` with the measurement hosts (plus `extraHosts`: the site's own Plausible and ad hosts from csp.json) in its connect-src and script-src. */
export function withMeasurementHosts(policy, extraHosts = []) {
  const parts = String(policy ?? "").split(";").map((part) => part.trim()).filter(Boolean);
  const named = (name) => parts.findIndex((part) => part.split(/\s+/)[0].toLowerCase() === name);
  const fallback = named("default-src");
  for (const [directive, hosts] of [["connect-src", MEASUREMENT_CONNECT_HOSTS], ["script-src", MEASUREMENT_SCRIPT_HOSTS]]) {
    let at = named(directive);
    if (at < 0) {
      if (fallback < 0) continue;
      parts.push(`${directive} ${parts[fallback].split(/\s+/).slice(1).join(" ")}`.trim());
      at = parts.length - 1;
    }
    const [name, ...sources] = parts[at].split(/\s+/);
    const kept = sources.filter((source) => source.toLowerCase() !== "'none'");
    const have = new Set(kept.map((source) => source.toLowerCase()));
    const added = [...hosts, ...extraHosts.filter((host) => /^https:\/\/[a-z0-9*.-]+$/i.test(String(host)))].filter((host) => !have.has(host.toLowerCase()) && have.add(host.toLowerCase()));
    if (!added.length && kept.length === sources.length) continue;
    parts[at] = [name, ...(kept.length || added.length ? [...kept, ...added] : ["'none'"])].join(" ");
  }
  return parts.join("; ");
}

function loadCspManifest(env, requestUrl) {
  let cached = cspManifestCache.get(env.ASSETS);
  if (!cached) {
    cached = env.ASSETS.fetch(new URL("/__shipsite/csp.json", requestUrl))
      .then(async (response) => {
        if (!response.ok) throw new Error(`status_${response.status}`);
        const manifest = await response.json();
        if (!manifest || typeof manifest !== "object" || typeof manifest.routes !== "object" || manifest.routes === null) {
          throw new Error("malformed_manifest");
        }
        return manifest;
      })
      .catch((error) => {
        console.warn(`csp-manifest-unavailable: withholding script-src (fail-open): ${error?.message ?? error}`);
        return null;
      });
    cspManifestCache.set(env.ASSETS, cached);
  }
  return cached;
}

// Request pathname -> manifest route key. Must stay behavior-identical to
// routeKeyForDistPath in scripts/generate-csp-manifest.mjs.
export function cspRouteKey(pathname) {
  let path = pathname;
  if (path.endsWith("/index.html")) path = path.slice(0, -"/index.html".length);
  else if (path.endsWith(".html")) path = path.slice(0, -".html".length);
  while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path === "" ? "/" : path;
}

// huggingface.co answers a model download whose Referer is a *.workers.dev
// page with a 404 and no CORS header, while the same request with no Referer,
// or with a custom-domain or pages.dev Referer, gets its CDN redirect and
// Access-Control-Allow-Origin (measured 2026-11-17). Under
// strict-origin-when-cross-origin every preview's on-device model failed to
// load and the tool fell back silently (Mashup Creator HTDemucs). A page on
// workers.dev (previews, dev Workers, a site with no domain yet) therefore
// sends no Referer off its own origin; a site on its own domain keeps the
// default policy, so ad networks, partners' referral reports and API keys
// restricted by referrer still see where the visitor came from. Must stay
// behavior-identical to referrerPolicyFor in worker.backend.mjs.
export function referrerPolicyFor(requestUrl) {
  let host = "";
  try { host = new URL(requestUrl).hostname.toLowerCase(); } catch { /* unparsable: strictest */ return "same-origin"; }
  return host === "workers.dev" || host.endsWith(".workers.dev") ? "same-origin" : "strict-origin-when-cross-origin";
}

// Search hygiene the asset layer leaves out (claude-seo audit of Beat Maker,
// 2026-11-18). Must stay behavior-identical to the same functions in
// worker.backend.mjs.
// - A visitor or crawler on plain http is sent to https once, permanently.
//   HSTS only works after a first https visit, and http answered 200, so
//   every page also existed at a second, insecure URL. Local hosts
//   (wrangler dev, the local stack) keep http.
export function httpsRedirectFor(requestUrl) {
  let url;
  try { url = new URL(requestUrl); } catch { return null; }
  if (url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || /^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  url.protocol = "https:";
  return url.toString();
}

// - A page or crawler request is moved with 301. Any other method (a
//   webhook or form POST sent to http) gets 308, because a 301 lets the
//   client resend it as a GET without its body.
export function httpsRedirectStatus(method) {
  return method === "GET" || method === "HEAD" ? 301 : 308;
}

// - The asset layer's trailing-slash redirect (/pricing -> /pricing/) is a
//   307, which says "temporary"; the slash URL is the canonical one for
//   good, so the redirect says so (308 keeps the method like 307 does).
export function permanentRedirectStatus(status) {
  return status === 307 ? 308 : status;
}

// - Next's hashed build output (/_next/static/), and the platform files
//   emit-static-assets.mjs names by their hash (/__shipsite/static/), never
//   change under their name, yet they were served max-age=0, so every page
//   view re-checked every script and stylesheet. Hashed files are cached for
//   a year, on a 304 too, since a revalidation answer replaces the cached
//   headers.
export function cacheControlFor(pathname, status) {
  return (status === 200 || status === 304) && (pathname.startsWith("/_next/static/") || pathname.startsWith("/__shipsite/static/")) ? "public, max-age=31536000, immutable" : null;
}

// Stylesheet recovery, worker half. The client kit (SiteEvents checkStyle)
// re-requests a hashed stylesheet whose first load failed; this keeps the
// exact bytes it needs available when the assets layer itself has moved on —
// a deploy mid-session whose hashed CSS name no longer exists answers 404 and
// the retry would fail again. Public hashed CSS is put into the edge cache on
// its first 200 and served back from there on a production 404. Only the
// exact same URL is restored, GET-only, no query, no Authorization/Range,
// text/css only, production only; anything else passes through untouched and
// cache trouble never blocks delivery.
async function retainedStyle(request, response, env, ctx) {
  const url = new URL(request.url);
  if (env.SHIPSITE_ENVIRONMENT !== "production" || request.method !== "GET" || url.search ||
      request.headers.has("Authorization") || request.headers.has("Range") ||
      !/^\/(?:_next\/static\/(?:chunks|css)|__shipsite\/static)\/(?:recipe\.)?[a-z0-9_-]{8,}\.css$/i.test(url.pathname)) return response;
  try {
    const cache = globalThis.caches?.default;
    if (!cache) return response;
    if (response.status === 404) {
      const old = await cache.match(url.href);
      if (old?.status === 200 && old.headers.get("X-Shipsite-Style") === "1" && /^text\/css\b/i.test(old.headers.get("Content-Type"))) return old;
    }
    if (ctx?.waitUntil && response.status === 200 && /^text\/css\b/i.test(response.headers.get("Content-Type")) &&
        !response.headers.has("Set-Cookie") && !/private|no-store/i.test(response.headers.get("Cache-Control"))) {
      const copy = new Response(response.clone().body, { headers: {
        "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=2592000, immutable", "X-Shipsite-Style": "1",
      } });
      ctx.waitUntil(cache.put(url.href, copy).catch(() => {}));
    }
  } catch { /* Cache availability never blocks asset delivery. */ }
  return response;
}

// Security headers for the site's own API answers (the contact form and the
// event sink). The transport rules hold on every response, not only pages:
// HSTS + nosniff everywhere, a preview marks itself noindex, production
// denies framing.
function secureApiHeaders(request, env, preview) {
  const headers = new Headers();
  headers.set("Content-Security-Policy", `base-uri 'self'; object-src 'none'; frame-src 'self'; frame-ancestors ${preview ? "https://shipsite.ai https://www.shipsite.ai" : "'none'"}; form-action 'self'`);
  headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", referrerPolicyFor(request.url));
  headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
  if (preview) headers.set("X-Robots-Tag", "noindex, nofollow");
  else headers.set("X-Frame-Options", "DENY");
  return headers;
}

function dressResponse(response, request, env, preview) {
  const headers = new Headers(response.headers);
  for (const [name, value] of secureApiHeaders(request, env, preview)) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default {
  async fetch(request, env, ctx) {
    const secureUrl = httpsRedirectFor(request.url);
    if (secureUrl) return new Response(null, { status: httpsRedirectStatus(request.method), headers: { Location: secureUrl, "Cache-Control": "public, max-age=3600" } });
    const url = new URL(request.url);
    const preview = env.SHIPSITE_ENVIRONMENT === "preview";
    // The site's own form endpoints: POST-only. A visitor who opens one in a
    // browser is sent to a page (the contact form, or the tool), never raw
    // JSON; every answer carries the transport headers like a page does.
    if (url.pathname === "/api/_site/contact" || url.pathname === "/api/_site/events") {
      let apiResponse;
      if (request.method === "POST") {
        apiResponse = url.pathname === "/api/_site/contact" ? await handleContact(request, env) : await handleEvents(request, env);
      } else {
        const target = new URL(url.pathname === "/api/_site/contact" ? "/contact/" : "/", url.origin);
        apiResponse = new Response(null, { status: 303, headers: { Location: target.toString(), "Cache-Control": "no-store" } });
      }
      return dressResponse(apiResponse, request, env, preview);
    }
    // GET /api/auth/config — the sign-in readiness contract the header's
    // account area reads. This launch binds no Google client, so
    // sign_in_ready stays false and the control renders its disabled
    // "Sign-in coming soon" state; it links into /api/auth only once a real
    // client id and secret are bound. Key presence is read, never the value.
    if (url.pathname === "/api/auth/config" && request.method === "GET") {
      return dressResponse(
        new Response(JSON.stringify({ sign_in_ready: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) }), {
          headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
        }),
        request,
        env,
        preview,
      );
    }
    // The sign-in routes. /api/auth/google/start sends the visitor to
    // Google's consent screen (a 409 json when no client id/secret is
    // bound, so the account area can show its honest not-configured state);
    // the callback validates the state, stores the session row and sets the
    // HttpOnly session cookie; /api/auth/me reads it back; logout clears it.
    if (url.pathname === "/api/auth/google/start") {
      return dressResponse(await handleGoogleStart(request, env), request, env, preview);
    }
    if (url.pathname === "/api/auth/google/callback") {
      return dressResponse(await handleGoogleCallback(request, env), request, env, preview);
    }
    if (url.pathname === "/api/auth/me" && request.method === "GET") {
      return dressResponse(await handleAuthMe(request, env), request, env, preview);
    }
    if (url.pathname === "/api/auth/logout" && request.method === "POST") {
      return dressResponse(await handleAuthLogout(request, env), request, env, preview);
    }
    // POST /api/auth/logout — ends the session. With no session ever issued
    // there is nothing to clear; answer the JSON ok the header's sign-out
    // fetch expects.
    if (url.pathname === "/api/auth/logout" && request.method === "POST") {
      return dressResponse(
        new Response(JSON.stringify({ ok: true }), {
          headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
        }),
        request,
        env,
        preview,
      );
    }
    // The commerce routes. /api/pay/checkout persists the opaque order in D1
    // (bound to the buyer session, project, store, tier, amount and currency)
    // and redirects to Waffo's hosted checkout — signed-out buyers are sent
    // to sign-in first; /api/pay/return verifies the settled order
    // server-side and grants once; /api/pay/webhook is the signed, deduped
    // callback through the same idempotent grant; /api/pay/status reports
    // the key, project and product binding. Every target is a literal
    // same-site path or the provider's own hosted URL, never request data.
    if (url.pathname === "/api/pay/checkout") {
      return dressResponse(await handlePayCheckout(request, env), request, env, preview);
    }
    if (url.pathname === "/api/pay/portal") {
      return dressResponse(await handlePayPortal(request, env), request, env, preview);
    }
    if (url.pathname === "/api/pay/status" && request.method === "GET") {
      return dressResponse(await handlePayStatus(request, env), request, env, preview);
    }
    if (url.pathname === "/api/pay/plan" && request.method === "GET") {
      return dressResponse(await handlePayPlan(request, env), request, env, preview);
    }
    if (url.pathname === "/api/pay/report/use" && request.method === "POST") {
      return dressResponse(await handleReportUse(request, env), request, env, preview);
    }
    if (url.pathname === "/api/pay/return") {
      return dressResponse(await handlePayReturn(request, env), request, env, preview);
    }
    if (url.pathname === "/api/pay/webhook" && request.method === "POST") {
      return dressResponse(await handlePayWebhook(request, env), request, env, preview);
    }
    let response = await env.ASSETS.fetch(request);
    response = await retainedStyle(request, response, env, ctx);
    const headers = new Headers(response.headers);
    const cacheControl = cacheControlFor(new URL(request.url).pathname, response.status);
    if (cacheControl) headers.set("Cache-Control", cacheControl);
    // A page must never survive a deploy: an old page names hashed chunks the
    // new assets layer no longer has, and the visitor gets a page whose
    // scripts 404 (verify_live hit exactly that on an edge-cached home page:
    // two 404 chunks, no hydration, dead tool). Hashed assets keep their
    // immutable caching above; every HTML answer is re-fetched every time.
    else if ((headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) headers.set("Cache-Control", "no-store");
    // The assets layer answers a miss (404) with no Content-Type header at
    // all. Paired with the nosniff header this worker always sets, firefox
    // reports any such script/style miss as `blocked due to MIME type ("")
    // mismatch` — which reads like a serving bug and buried a propagation
    // 404 behind a MIME mystery (run_2873ca24-9c0-infra, 2026-08-12). A body
    // without a declared type is served as plain text, so the block message
    // names an honest type and the 404 stays diagnosable as a 404.
    if (!headers.has("Content-Type")) headers.set("Content-Type", "text/plain; charset=utf-8");
    // A preview on any host marks itself noindex on every page and redirect.
    if (preview) {
      const type = (headers.get("Content-Type") ?? "").toLowerCase();
      if (type.includes("text/html") || response.status >= 300) headers.set("X-Robots-Tag", "noindex, nofollow");
    }
    headers.set("Content-Security-Policy", `base-uri 'self'; object-src 'none'; frame-src 'self' https://www.youtube-nocookie.com; frame-ancestors ${preview ? "https://shipsite.ai https://www.shipsite.ai" : "'none'"}; form-action 'self' https://accounts.google.com https://connect.stripe.com`);
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
    headers.set("X-Content-Type-Options", "nosniff");
    if (!preview) headers.set("X-Frame-Options", "DENY");
    else headers.delete("X-Frame-Options");
    headers.set("Referrer-Policy", referrerPolicyFor(request.url));
    headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
    if (env.CF_VERSION_METADATA?.id) headers.set("X-Shipsite-Worker-Version", env.CF_VERSION_METADATA.id);
    const enforceScriptSrc = String(env.CSP_SCRIPT_SRC ?? "").toLowerCase() === "enforce";
    if (enforceScriptSrc && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      // Unknown paths serve the exported 404 page, so its hashes are the
      // right ones for every 404 response regardless of the requested path.
      const routeKey = response.status === 404 ? "/404" : cspRouteKey(new URL(request.url).pathname);
      const hashes = manifest?.routes?.[routeKey];
      if (Array.isArray(hashes)) {
        const hosts = Array.isArray(manifest.hosts) ? manifest.hosts : [];
        const scriptSrc = ["script-src 'self' 'wasm-unsafe-eval' blob:", ...hosts, ...hashes.map((hash) => `'${hash}'`)].join(" ");
        headers.set("Content-Security-Policy", `${headers.get("Content-Security-Policy")}; ${scriptSrc}; worker-src 'self' blob:`);
      } else if (manifest) {
        console.warn(`csp-route-unmapped:${routeKey} — withholding script-src (fail-open)`);
      }
    }
    const policy = headers.get("Content-Security-Policy") ?? "";
    if (/(^|;)\s*(connect-src|script-src|default-src)\s/i.test(policy) && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      headers.set("Content-Security-Policy", withMeasurementHosts(policy, Array.isArray(manifest?.hosts) ? manifest.hosts : []));
    }
    const status = permanentRedirectStatus(response.status);
    return new Response(response.body, { status, statusText: status === response.status ? response.statusText : "Permanent Redirect", headers });
  },
};
