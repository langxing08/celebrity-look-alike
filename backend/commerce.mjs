// The site's commerce routes: /api/pay/status, /api/pay/checkout,
// /api/pay/return and /api/pay/webhook, backed by Waffo checkout sessions and
// the site's own D1 order/entitlement tables.
//
// Contract kept (Shipsite payments rules): the opaque order is persisted bound
// to the buyer session, project, store, tier, period, amount and currency
// before the redirect; on return (and on the webhook) the exact original order
// is retrieved server-side with the same credentials, every binding is checked
// (store, mode, amount, currency, tier), and one shared atomic idempotent grant
// keyed by store, mode and order settles it. Pending, refunded, mismatched or
// unverifiable orders are never granted.
import { randomUUID } from "node:crypto";
import {
  paymentContext,
  createCheckoutSession,
  fetchOnetimeOrder,
  findOnetimeOrderByExternalId,
  verifyWebhookSignature,
} from "./waffo.mjs";

const PRICING_PATH = "/pricing/";
const CHECKOUT_SUCCESS_TARGET = `${PRICING_PATH}?checkout=success`;
const CHECKOUT_CANCELLED_TARGET = `${PRICING_PATH}?checkout=cancelled`;
const CHECKOUT_UNAVAILABLE_TARGET = `${PRICING_PATH}?checkout=unavailable`;
const CHECKOUT_PENDING_TARGET = `${PRICING_PATH}?checkout=pending`;

// The pricing contract's one tier: a one-time $9.99 full report.
const TIERS = {
  report: { tier: "report", period: "onetime", amountUsd: "9.99", currency: "USD", productVar: "WAFFO_PRODUCT_REPORT" },
};

function redirect(path, origin) {
  return new Response(null, { status: 303, headers: { Location: new URL(path, origin).toString(), "Cache-Control": "no-store" } });
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

const PAID_STATUS = /^(paid|paid_out|complete[d]?|settled|succeed(ed)?|captured)$/i;
const REFUND_STATUS = /refund/i;

export async function readSessionRow(env, request) {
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

export function payStatusPayload(env) {
  const ctx = paymentContext(env);
  const keysBound = Boolean(ctx.merchantId && ctx.privateKey);
  const products = {};
  if (ctx.productId) products.report = ctx.productId;
  return {
    keysBound,
    mode: ctx.mode,
    ready: keysBound && Boolean(ctx.storeId && ctx.productId),
    project: ctx.project,
    store: ctx.storeId,
    products,
  };
}

export async function handlePayStatus(request, env) {
  return json(payStatusPayload(env));
}

export async function handlePayCheckout(request, env) {
  const url = new URL(request.url);
  const origin = url.origin;
  const ctx = paymentContext(env);
  const plan = url.searchParams.get("plan") ?? "";
  const tier = TIERS[plan];
  // When the checkout cannot be created the buyer is sent back to /pricing/
  // with the plan preserved (never the raw query value: only a validated tier
  // name goes into the redirect, P51) — the page renders a retry link back
  // into this checkout instead of a dead end.
  const unavailableTarget = tier
    ? `${PRICING_PATH}?checkout=unavailable&plan=${tier.tier}`
    : CHECKOUT_UNAVAILABLE_TARGET;
  if (!tier || !ctx.storeId || !(tier.productVar in env) || !env[tier.productVar] || !(ctx.merchantId && ctx.privateKey)) {
    return redirect(unavailableTarget, origin);
  }
  const session = await readSessionRow(env, request);
  if (!session) {
    // A signed-out buyer signs in first and comes straight back to this same
    // checkout: the return address is the literal /api/pay/checkout path with
    // only the already-validated plan name carried through.
    return redirect(`/api/auth/google/start?returnTo=${encodeURIComponent(`/api/pay/checkout?plan=${plan}`)}`, origin);
  }
  const orderId = randomUUID();
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO shipsite_orders (id, project, store_id, mode, tier, period, amount_usd, currency, buyer_sid, buyer_email, status, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'pending', ?11, ?11)`,
  ).bind(orderId, ctx.project, ctx.storeId, ctx.mode, tier.tier, tier.period, tier.amountUsd, tier.currency, session.sid, session.email, now).run();
  let checkout;
  try {
    checkout = await createCheckoutSession(ctx, {
      productId: env[tier.productVar],
      currency: tier.currency,
      successUrl: new URL(`/api/pay/return?order=${orderId}`, origin).toString(),
      cancelUrl: new URL(CHECKOUT_CANCELLED_TARGET, origin).toString(),
      buyerEmail: session.email,
      lockBuyerEmail: false,
      metadata: { shipsite_order_id: orderId, shipsite_project_id: String(ctx.project ?? "") },
      orderMerchantExternalId: orderId,
    });
  } catch {
    return redirect(unavailableTarget, origin);
  }
  const checkoutUrl = checkout?.checkoutUrl;
  const sessionId = checkout?.sessionId;
  if (!checkoutUrl || !sessionId) return redirect(unavailableTarget, origin);
  await env.DB.prepare(
    `UPDATE shipsite_orders SET provider_session_id = ?2, updated_at = ?3 WHERE id = ?1`,
  ).bind(orderId, sessionId, new Date().toISOString()).run();
  return redirect(checkoutUrl, origin);
}

// One shared atomic idempotent grant, keyed by store, mode and order. Both the
// verified return and the verified webhook land here.
async function grantOrder(env, grant) {
  const key = `${grant.storeId}:${grant.mode}:${grant.orderId}`;
  const now = new Date().toISOString();
  const result = await env.DB.prepare(
    `INSERT INTO shipsite_entitlements (id, store_id, mode, order_id, tier, amount_usd, currency, buyer_sid, buyer_email, granted_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
     ON CONFLICT (id) DO NOTHING`,
  ).bind(key, grant.storeId, grant.mode, grant.orderId, grant.tier, grant.amountUsd, grant.currency, grant.buyerSid ?? null, grant.buyerEmail ?? null, now).run();
  const granted = (result?.meta?.changes ?? 0) > 0;
  if (granted) {
    await recordSiteEvent(env, "purchase", {
      offer: grant.tier,
      tier: grant.tier,
      amount_usd: Number(grant.amountUsd),
      currency: grant.currency,
      mode: grant.mode,
    }, grant.buyerSid ?? null);
  }
  return granted;
}

export async function recordSiteEvent(env, name, props, sid) {
  try {
    await env.DB.prepare(
      `INSERT INTO shipsite_events (name, props, occurred_at, sid) VALUES (?1, ?2, ?3, ?4)`,
    ).bind(name, JSON.stringify(props ?? {}), new Date().toISOString(), sid ?? null).run();
  } catch { /* analytics must never block payment */ }
}

// Every binding the site approved must match the order Waffo actually settled:
// store, mode, tier amount and currency. Anything else stays ungranted.
function orderMatches(order, ctx, tier, orderId) {
  if (!order || typeof order !== "object") return false;
  if (order.storeId !== ctx.storeId) return false;
  if (Boolean(order.testMode) !== (ctx.mode === "test")) return false;
  if (order.orderMerchantExternalId && order.orderMerchantExternalId !== orderId) return false;
  const amount = order.total?.amount ?? order.subtotal?.amount;
  if (amount === undefined || Number(amount) !== Number(tier.amountUsd)) return false;
  const currency = order.total?.currency ?? order.currency;
  if (String(currency ?? "").toUpperCase() !== tier.currency) return false;
  return PAID_STATUS.test(String(order.status ?? ""));
}

async function settleReturn(env, ctx, orderId, tier, session) {
  let order = null;
  const row = await env.DB.prepare(
    `SELECT provider_order_id, provider_session_id FROM shipsite_orders WHERE id = ?1 AND store_id = ?2 AND mode = ?3 AND tier = ?4`,
  ).bind(orderId, ctx.storeId, ctx.mode, tier.tier).first();
  if (row?.provider_order_id) {
    try { order = await fetchOnetimeOrder(ctx, row.provider_order_id); } catch { order = null; }
  }
  if (!order) {
    try { order = await findOnetimeOrderByExternalId(ctx, orderId); } catch { order = null; }
  }
  if (!order || !orderMatches(order, ctx, tier, orderId)) return false;
  await env.DB.prepare(
    `UPDATE shipsite_orders SET status = 'paid', provider_order_id = ?2, updated_at = ?3 WHERE id = ?1`,
  ).bind(orderId, order.id, new Date().toISOString()).run();
  return grantOrder(env, {
    storeId: ctx.storeId,
    mode: ctx.mode,
    orderId,
    tier: tier.tier,
    amountUsd: tier.amountUsd,
    currency: tier.currency,
    buyerSid: session?.sid ?? null,
    buyerEmail: order.buyerEmail ?? session?.email ?? null,
  });
}

export async function handlePayReturn(request, env) {
  const url = new URL(request.url);
  const origin = url.origin;
  const ctx = paymentContext(env);
  const orderId = url.searchParams.get("order") ?? "";
  const tier = TIERS.report;
  if (!orderId || !ctx.storeId || !(ctx.merchantId && ctx.privateKey)) return redirect(CHECKOUT_UNAVAILABLE_TARGET, origin);
  const session = await readSessionRow(env, request);
  let settled = false;
  try { settled = await settleReturn(env, ctx, orderId, tier, session); } catch { settled = false; }
  return redirect(settled ? CHECKOUT_SUCCESS_TARGET : CHECKOUT_PENDING_TARGET, origin);
}

export async function handlePayWebhook(request, env) {
  const ctx = paymentContext(env);
  const rawBody = await request.text();
  const signature = request.headers.get("X-Waffo-Signature");
  if (!verifyWebhookSignature(rawBody, signature, ctx.mode)) {
    return json({ error: "invalid_signature" }, 400);
  }
  let event = null;
  try { event = JSON.parse(rawBody); } catch { return json({ error: "invalid_body" }, 400); }
  const type = String(event?.type ?? event?.eventType ?? "");
  const eventId = String(event?.id ?? event?.eventId ?? `${type}:${event?.data?.orderId ?? ""}:${event?.createdAt ?? ""}`);
  if (!type || !eventId) return json({ ok: true });
  // Dedupe replays and delayed deliveries: one applied row per event id.
  const applied = await env.DB.prepare(
    `INSERT INTO shipsite_applied_events (event_id, applied_at) VALUES (?1, ?2) ON CONFLICT (event_id) DO NOTHING`,
  ).bind(eventId, new Date().toISOString()).run();
  if ((applied?.meta?.changes ?? 0) === 0) return json({ ok: true, duplicate: true });

  const data = event.data ?? event.order ?? {};
  const orderId = String(data.orderId ?? data.id ?? "");
  const tier = TIERS.report;
  try {
    if (orderId && /^order\.(completed|paid)|payment\.(succeeded|captured)/i.test(type)) {
      // Settle the same way the return does: verify server-side, grant once.
      let order = null;
      try { order = await fetchOnetimeOrder(ctx, orderId); } catch { order = null; }
      const externalId = order?.orderMerchantExternalId ?? data.metadata?.shipsite_order_id ?? data.orderMetadata?.shipsite_order_id;
      if (!order && externalId) {
        try { order = await findOnetimeOrderByExternalId(ctx, externalId); } catch { order = null; }
      }
      const bound = externalId || orderId;
      if (order && orderMatches(order, ctx, tier, bound)) {
        await env.DB.prepare(
          `UPDATE shipsite_orders SET status = 'paid', provider_order_id = ?2, updated_at = ?3 WHERE id = ?1`,
        ).bind(bound, order.id, new Date().toISOString()).run();
        await grantOrder(env, {
          storeId: ctx.storeId,
          mode: ctx.mode,
          orderId: bound,
          tier: tier.tier,
          amountUsd: tier.amountUsd,
          currency: tier.currency,
          buyerEmail: order.buyerEmail ?? data.buyerEmail ?? null,
        });
      }
    } else if (orderId && (REFUND_STATUS.test(type) || REFUND_STATUS.test(String(data.status ?? "")))) {
      await env.DB.prepare(`UPDATE shipsite_orders SET status = 'refunded', updated_at = ?2 WHERE id = ?1`).bind(orderId, new Date().toISOString()).run();
      await env.DB.prepare(`DELETE FROM shipsite_entitlements WHERE store_id = ?1 AND mode = ?2 AND order_id = ?3`)
        .bind(ctx.storeId, ctx.mode, orderId).run();
      await recordSiteEvent(env, "refund", { offer: tier.tier, tier: tier.tier, amount_usd: Number(tier.amountUsd), mode: ctx.mode }, null);
    }
  } catch { /* a grant failure must not fail the webhook ack; the event is deduped */ }
  return json({ ok: true });
}

export async function entitlementFor(env, session) {
  if (!session) return null;
  try {
    return await env.DB.prepare(
      `SELECT tier, granted_at FROM shipsite_entitlements WHERE buyer_sid = ?1 OR buyer_email = ?2 ORDER BY granted_at DESC LIMIT 1`,
    ).bind(session.sid, session.email).first();
  } catch {
    return null;
  }
}

// GET /api/pay/plan — the visitor's plan as JSON, for every caller. Signed
// out, it answers the free plan; signed in with a settled purchase (the same
// lookup the tool area uses), it answers the report plan. The limits come
// from one place so the answer cannot drift from what checkout actually
// sells: the free tier runs 5 ranked matches on the device with no quota,
// and the one-time report extends that to the 12-match list, face analysis
// and the PDF report (pricing.md, monetization/1.3).
const PLAN_LIMITS = {
  free: { rankedMatches: 5, faceAnalysis: false, resultCard: true, pdfReport: false, quota: null },
  report: { rankedMatches: 12, faceAnalysis: true, resultCard: true, pdfReport: true, quota: null },
};

export async function handlePayPlan(request, env) {
  const ctx = paymentContext(env);
  let session = null;
  try { session = await readSessionRow(env, request); } catch { session = null; }
  const entitlement = await entitlementFor(env, session);
  const paid = Boolean(entitlement && ctx.storeId);
  return json({
    paid,
    plan: paid ? TIERS.report.tier : "free",
    limits: paid ? PLAN_LIMITS.report : PLAN_LIMITS.free,
  });
}
