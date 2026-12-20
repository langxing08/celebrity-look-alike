// The site's Google sign-in: /api/auth/google/start, /api/auth/google/callback,
// the session read /api/auth/me and /api/auth/logout. Sessions live in the
// site's D1 (shipsite_sessions) behind an HttpOnly cookie; the redirect target
// is always a literal same-site relative path, never request data (P51).
import { randomBytes, randomUUID } from "node:crypto";
import { entitlementFor, recordSiteEvent } from "./commerce.mjs";

const SESSION_COOKIE = "shipsite_session";
const STATE_COOKIE = "shipsite_oauth_state";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_ENDPOINT = "https://openidconnect.googleapis.com/v1/userinfo";

// Same-site relative path only: must start with one "/" and never "//" or "/\".
function safeReturnTo(value) {
  const candidate = String(value ?? "");
  if (!candidate.startsWith("/") || candidate.startsWith("//") || candidate.startsWith("/\\")) return "/pricing/";
  return candidate;
}

// A sign-in failure must not dead-end the buyer on /pricing/. The first
// failure sends them back into the checkout they were heading for — the
// preserved returnTo plus a one-shot `sign_in=failed&reason=X` marker, so
// /api/pay/checkout can tell which hop failed, log it, and still open the
// hosted checkout. If the retry's own sign-in also fails, give up to
// /pricing/ with the reason. Every failure is logged server-side (console +
// recordSiteEvent) with its exact reason so an owner test can be diagnosed
// from the logs alone.
async function signInFailedRedirect(env, returnTo, reason, origin, clearState) {
  const retried = returnTo.includes("sign_in=failed");
  const target = retried
    ? `/pricing/?sign_in=failed&reason=${reason}`
    : `${returnTo}${returnTo.includes("?") ? "&" : "?"}sign_in=failed&reason=${reason}`;
  console.error(`[auth] google sign-in failed: reason=${reason} failure=${retried ? "second" : "first"}`);
  try {
    await recordSiteEvent(env, "sign_in_failed", { reason, failure: retried ? "second" : "first" });
  } catch { /* logging must never break the redirect */ }
  return redirect(target, origin, [["Set-Cookie", clearState]]);
}

function encodeCookie(name, value, maxAgeSeconds) {
  const parts = [`${name}=${value}`, "Path=/", "Secure", "HttpOnly", "SameSite=Lax"];
  if (maxAgeSeconds !== undefined) parts.push(`Max-Age=${maxAgeSeconds}`);
  return parts.join("; ");
}

function json(body, status = 200, extraHeaders = []) {
  const headers = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  for (const [name, value] of extraHeaders) headers.append(name, value);
  return new Response(JSON.stringify(body), { status, headers });
}

function redirect(location, origin, extraHeaders = []) {
  const headers = new Headers({ Location: new URL(location, origin).toString(), "Cache-Control": "no-store" });
  for (const [name, value] of extraHeaders) headers.append(name, value);
  return new Response(null, { status: 303, headers });
}

export async function handleGoogleStart(request, env) {
  const url = new URL(request.url);
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return json({ error: "google_auth_not_configured" }, 409);
  }
  const returnTo = safeReturnTo(url.searchParams.get("returnTo"));
  const state = randomBytes(16).toString("hex");
  const redirectUri = new URL("/api/auth/google/callback", url.origin).toString();
  const authorizeUrl = new URL(GOOGLE_AUTH_ENDPOINT);
  authorizeUrl.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  authorizeUrl.searchParams.set("redirect_uri", redirectUri);
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set("scope", "openid email profile");
  authorizeUrl.searchParams.set("state", state);
  authorizeUrl.searchParams.set("prompt", "select_account");
  return new Response(null, {
    status: 302,
    headers: {
      Location: authorizeUrl.toString(),
      "Cache-Control": "no-store",
      // encodeURIComponent the whole "state|returnTo" payload: the raw value
      // carries "/" "?" "=" from the returnTo path, which some browsers and
      // proxies mangle on the way back, so the callback's state check fails
      // and the buyer lands on ?sign_in=failed instead of the checkout.
      // handleGoogleCallback decodes it with decodeURIComponent before
      // splitting on "|".
      "Set-Cookie": encodeCookie(STATE_COOKIE, encodeURIComponent(`${state}|${returnTo}`), 600),
    },
  });
}

export async function handleGoogleCallback(request, env) {
  const url = new URL(request.url);
  const origin = url.origin;
  const code = url.searchParams.get("code") ?? "";
  const state = url.searchParams.get("state") ?? "";
  const cookies = request.headers.get("Cookie") ?? "";
  const match = cookies.match(new RegExp(`(?:^|;\\s*)${STATE_COOKIE}=([^;]+)`));
  const cookieValue = match ? decodeURIComponent(match[1]) : "";
  const sep = cookieValue.indexOf("|");
  const expectedState = sep === -1 ? "" : cookieValue.slice(0, sep);
  const returnTo = safeReturnTo(sep === -1 ? "" : cookieValue.slice(sep + 1));
  const clearState = encodeCookie(STATE_COOKIE, "", 0);
  if (!code || !state || state !== expectedState) {
    return signInFailedRedirect(env, returnTo, "state", origin, clearState);
  }
  let accessToken = null;
  try {
    const tokenRes = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: new URL("/api/auth/google/callback", origin).toString(),
        grant_type: "authorization_code",
      }).toString(),
    });
    const tokenJson = await tokenRes.json().catch(() => null);
    accessToken = tokenJson?.access_token ?? null;
  } catch {
    accessToken = null;
  }
  let profile = null;
  if (accessToken) {
    try {
      const infoRes = await fetch(GOOGLE_USERINFO_ENDPOINT, { headers: { authorization: `Bearer ${accessToken}` } });
      profile = await infoRes.json().catch(() => null);
    } catch {
      profile = null;
    }
  }
  if (!profile?.email || !profile?.sub) {
    return signInFailedRedirect(env, returnTo, "profile", origin, clearState);
  }
  const sid = randomUUID();
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO shipsite_sessions (sid, google_sub, email, name, picture, created_at, expires_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
  ).bind(sid, String(profile.sub), String(profile.email), profile.name ? String(profile.name) : null, profile.picture ? String(profile.picture) : null, new Date(now).toISOString(), new Date(now + SESSION_TTL_MS).toISOString()).run();
  const sessionCookie = encodeCookie(SESSION_COOKIE, sid, Math.floor(SESSION_TTL_MS / 1000));
  // orq_r143bs1zkz: AccountArea reads document.cookie for this non-HttpOnly
  // hint before calling /api/auth/me — without it the returned page reads as
  // signed out even though the HttpOnly session cookie was set.
  const hintCookie = `shipsite_session_hint=1; Path=/; Secure; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`;
  return redirect(returnTo, origin, [["Set-Cookie", sessionCookie], ["Set-Cookie", hintCookie], ["Set-Cookie", clearState]]);
}

export async function handleAuthMe(request, env) {
  const session = await readSession(request, env);
  if (!session) return json({ ok: false, signed_in: false, signedIn: false }, 401);
  const entitlement = await entitlementFor(env, session);
  return json({
    ok: true,
    signed_in: true,
    signedIn: true,
    user: { email: session.email, name: session.name ?? null, picture: session.picture ?? null },
    plan: entitlement ? entitlement.tier : "free",
    subscription: false,
  });
}

async function readSession(request, env) {
  const cookies = request.headers.get("Cookie") ?? "";
  const match = cookies.match(/(?:^|;\s*)shipsite_session=([A-Za-z0-9-]+)/);
  if (!match) return null;
  try {
    return await env.DB.prepare(
      `SELECT sid, email, name, picture FROM shipsite_sessions WHERE sid = ?1 AND expires_at > ?2`,
    ).bind(match[1], new Date().toISOString()).first();
  } catch {
    return null;
  }
}

export async function handleAuthLogout(request, env) {
  const cookies = request.headers.get("Cookie") ?? "";
  const match = cookies.match(/(?:^|;\s*)shipsite_session=([A-Za-z0-9-]+)/);
  if (match) {
    try {
      await env.DB.prepare(`DELETE FROM shipsite_sessions WHERE sid = ?1`).bind(match[1]).run();
    } catch { /* the cookie is cleared regardless */ }
  }
  return json({ ok: true }, 200, [[
    "Set-Cookie",
    `${SESSION_COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`,
  ], [
    "Set-Cookie",
    "shipsite_session_hint=; Path=/; Secure; SameSite=Lax; Max-Age=0",
  ]]);
}
