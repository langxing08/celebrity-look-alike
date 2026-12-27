// Waffo (Pancake) REST client for the site's own checkout, order retrieval and
// webhook verification. The request signing scheme, the checkout create-session
// action and the built-in webhook public keys follow @waffo/pancake-ts@0.30.0
// (dist/index.js); the keys are public material and live in waffo-keys.mjs.
import { createHash, createSign, createVerify } from "node:crypto";
import { WAFFO_WEBHOOK_TEST_PUBLIC_KEY, WAFFO_WEBHOOK_PROD_PUBLIC_KEY } from "./waffo-keys.mjs";

const API_ORIGIN = "https://api.waffo.ai";
const SIGNATURE_TOLERANCE_MS = 5 * 60 * 1000;

export function paymentContext(env) {
  // The environment decides the keys, never key discovery: production always
  // charges with the live PAYMENT_* keys, the preview with the PAYMENT_TEST_* keys.
  const preview = env.SHIPSITE_ENVIRONMENT !== "production";
  const merchantId = preview ? env.PAYMENT_TEST_MERCHANT_ID : env.PAYMENT_MERCHANT_ID;
  const rawKey = preview ? env.PAYMENT_TEST_PRIVATE_KEY : env.PAYMENT_PRIVATE_KEY;
  // A key stored with escaped newlines (a paste artifact) is normalized here.
  const privateKey = rawKey ? rawKey.replace(/\\n/g, "\n") : null;
  return {
    preview,
    mode: preview ? "test" : "live",
    merchantId: merchantId ?? null,
    privateKey: privateKey ?? null,
    storeId: env.WAFFO_STORE_ID ?? null,
    productId: env.WAFFO_PRODUCT_REPORT ?? null,
    project: env.SHIPSITE_PROJECT_ID ?? null,
  };
}

function signedHeaders(ctx, path, body, idempotent) {
  const ts = Date.now().toString();
  const digest = createHash("sha256").update(body).digest("base64");
  // The idempotency key must be alphanumeric only: the Waffo gateway rejects a
  // key containing base64 characters ("+", "/", "=") with 400 "Invalid
  // idempotency key format", which failed most create-session calls (probe:
  // 7 of 8 attempts) and sent the buyer back to /pricing?checkout=unavailable.
  // Hex digest slice is alphanumeric. Only the create-session mutation is
  // idempotent (deterministic per body, so the Worker's own retry reuses the
  // same key and returns the first session). Read-only queries (order
  // retrieval) get a per-call key: a deterministic key made Waffo replay a
  // stale cached order list forever, so a settled order never became visible
  // to the return handler (probe: Worker saw 2 orders while a fresh identical
  // query saw 11, target included).
  const idempotencyKey = idempotent
    ? createHash("sha256").update(body).digest("hex").slice(0, 32)
    : createHash("sha256").update(`${body}\n${ts}`).digest("hex").slice(0, 32);
  const signer = createSign("RSA-SHA256");
  signer.update(`POST\n${path}\n${ts}\n${digest}`);
  return {
    "content-type": "application/json",
    "x-merchant-id": ctx.merchantId,
    "x-timestamp": ts,
    "x-signature": signer.sign(ctx.privateKey, "base64"),
    "x-idempotency-key": idempotencyKey,
    "x-api-version": "2026-01-01",
  };
}

async function waffoPost(ctx, path, params, idempotent = true) {
  const body = JSON.stringify(params ?? {});
  const res = await fetch(API_ORIGIN + path, {
    method: "POST",
    headers: signedHeaders(ctx, path, body, idempotent),
    body,
  });
  let json = null;
  try { json = await res.json(); } catch { /* non-JSON error body */ }
  if (!res.ok) {
    const message = json?.errors?.[0]?.message ?? json?.message ?? `status_${res.status}`;
    throw Object.assign(new Error(`waffo:${path}:${message}`), { status: res.status, waffo: json });
  }
  return json?.data ?? json;
}

export async function createCheckoutSession(ctx, params) {
  return waffoPost(ctx, "/v1/actions/checkout/create-session", params);
}

// Server-side retrieval: the one-time order is looked up with the same test/live
// credentials the checkout was created with, never from the browser.
export async function fetchOnetimeOrder(ctx, orderId) {
  const query = `query($id: String!) { onetimeOrder(id: $id) { id status orderMerchantExternalId testMode storeId buyerEmail currency total { amount currency } subtotal { amount } discountAmount { amount } metadata } }`;
  const data = await waffoPost(ctx, "/v1/graphql", { query, variables: { id: orderId } }, false);
  return data?.onetimeOrder ?? null;
}

// The checkout session does not carry the ORD_ id, so a return before the
// webhook arrived finds the order in the store's recent one-time orders and
// matches it on the order's own merchant external id (the opaque order id this
// site persisted before the redirect). Bounded: 20 most recent orders.
export async function findOnetimeOrderByExternalId(ctx, externalId) {
  const query = `query($store: String!, $limit: Int) { onetimeOrders(storeId: $store, limit: $limit) { id status orderMerchantExternalId testMode storeId buyerEmail currency total { amount currency } subtotal { amount } discountAmount { amount } metadata } }`;
  const data = await waffoPost(ctx, "/v1/graphql", { query, variables: { store: ctx.storeId, limit: 20 } }, false);
  const list = data?.onetimeOrders ?? data?.onetimeOrders?.edges ?? [];
  const rows = Array.isArray(list) ? list : (list.nodes ?? []);
  return rows.find((row) => row?.orderMerchantExternalId === externalId) ?? null;
}

// Webhook signature: X-Waffo-Signature: t=<unix ms>,v1=<base64 rsa-sha256 of
// "<t>.<raw body>">, verified with the platform's built-in public key for the
// mode the Worker runs in (no stored secret — Waffo has none).
function publicKeyForMode(mode) {
  return mode === "test" ? WAFFO_WEBHOOK_TEST_PUBLIC_KEY : WAFFO_WEBHOOK_PROD_PUBLIC_KEY;
}

export function verifyWebhookSignature(rawBody, signatureHeader, mode) {
  if (!signatureHeader || typeof signatureHeader !== "string") return false;
  let t = "";
  let v1 = "";
  for (const pair of signatureHeader.split(",")) {
    const eq = pair.indexOf("=");
    if (eq === -1) continue;
    const key = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (key === "t") t = value;
    else if (key === "v1") v1 = value;
  }
  if (!t || !v1) return false;
  const ts = Number(t);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > SIGNATURE_TOLERANCE_MS) return false;
  try {
    const verifier = createVerify("RSA-SHA256");
    verifier.update(`${t}.${rawBody}`);
    return verifier.verify(publicKeyForMode(mode), v1, "base64");
  } catch {
    return false;
  }
}
