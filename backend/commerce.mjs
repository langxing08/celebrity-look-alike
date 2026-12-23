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
  fetchSubscriptionOrder,
  findSubscriptionOrderByExternalId,
  verifyWebhookSignature,
} from "./waffo.mjs";
import {
  TIERS,
  tierFor,
  isSubscriptionTier,
  grantExpiryFor,
  FREE_RUNS_PER_MONTH,
  FREE_MATCHES_PER_RUN,
  PAID_MATCHES_PER_RUN,
  PLUS_REPORTS_PER_MONTH,
} from "./tiers.mjs";

const PRICING_PATH = "/pricing/";
const CHECKOUT_SUCCESS_TARGET = `${PRICING_PATH}?checkout=success`;
const CHECKOUT_CANCELLED_TARGET = `${PRICING_PATH}?checkout=cancelled`;
const CHECKOUT_UNAVAILABLE_TARGET = `${PRICING_PATH}?checkout=unavailable`;
const CHECKOUT_PENDING_TARGET = `${PRICING_PATH}?checkout=pending`;

// The pricing contract's tiers live in tiers.mjs — shared with entitlements.mjs
// and /api/pay/plan so the site cannot sell a limit the plan route does not
// publish: the one-time Full Report and Lookalike Plus (monthly and yearly).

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
  // One product per pricing-contract tier, so /api/pay/status reports what
  // checkout actually charges with: the one-time report and both Plus periods.
  const products = Object.fromEntries(
    Object.entries({ ...ctx.productIds }).filter(([, id]) => Boolean(id)),
  );
  return {
    keysBound,
    mode: ctx.mode,
    ready: keysBound && Boolean(ctx.storeId && products.report),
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
  const tier = tierFor(plan);
  // When the checkout cannot be created the buyer is sent back to /pricing/
  // with the plan preserved (never the raw query value: only a validated tier
  // name goes into the redirect, P51) — the page renders a retry link back
  // into this checkout instead of a dead end.
  const unavailableTarget = tier
    ? `${PRICING_PATH}?checkout=unavailable&plan=${tier.tier}`
    : CHECKOUT_UNAVAILABLE_TARGET;
  if (!tier || !ctx.storeId || !(tier.productVar in env) || !env[tier.productVar] || !(ctx.merchantId && ctx.privateKey)) {
    console.error(
      `[pay] checkout unavailable at config: plan=${plan} hasTier=${Boolean(tier)} store=${Boolean(ctx.storeId)} productBound=${tier ? Boolean(env[tier.productVar]) : false} keysBound=${Boolean(ctx.merchantId && ctx.privateKey)}`,
    );
    try {
      await recordSiteEvent(env, "checkout_unavailable", { stage: "config", plan: tier?.tier ?? "unknown" });
    } catch { /* logging must never break the redirect */ }
    return redirect(unavailableTarget, origin);
  }
  // Hop logging: this route is entered fresh (no marker), as the one-shot
  // retry after a sign-in failure (?sign_in=failed&reason=X — the marker
  // /api/auth/google/callback's failure redirect appended to the preserved
  // returnTo), or from the pricing page's retry link. The distinct params
  // keep each hop tellable from the logs and from the query alone.
  const signInFailReason =
    url.searchParams.get("sign_in") === "failed"
      ? ((url.searchParams.get("reason") ?? "").match(/^[a-z_]{1,32}$/)?.[0] ?? "unknown")
      : null;
  const session = await readSessionRow(env, request);
  // Funnel audit (owner conversion fix orq_r1wxsq041a, recovery orq_r1ufward1m):
  // every entry into the paid checkout records checkout_open in the same
  // shipsite_events sink the client kit's cta_click/task events use. The
  // checkout id is a stable anonymous attempt id — a fresh UUID, or the one
  // minted before a Google sign-in hop and carried back in the query (a
  // strict-UUID match only) — so rendered / login_required rows and the
  // persisted order can be tied together and expired unpaid checkouts
  // audited later. It names the attempt, never the person, and never steers
  // a redirect (P51).
  const carriedCheckoutId =
    (url.searchParams.get("co") ?? "").match(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)?.[0] ?? null;
  const checkoutId = carriedCheckoutId ?? randomUUID();
  const openedAt = new Date().toISOString();
  try {
    await recordSiteEvent(env, "checkout_entered", {
      plan: tier.tier,
      hadSession: Boolean(session),
      signInFailReason,
    }, session?.sid);
    await recordSiteEvent(env, "checkout_open", {
      reason: "checkout_page_rendered",
      checkout_id: checkoutId,
      ts: openedAt,
      plan: tier.tier,
    }, session?.sid);
  } catch { /* logging must never break checkout */ }
  if (session) {
    // Regression guard (owner request: sign-in state must be remembered): a
    // valid shipsite_session cookie goes straight to the hosted checkout —
    // no Google hop, no prompt=select_account second consent. The session
    // cookie survives the whole OAuth detour (Path=/, SameSite=Lax, 30d),
    // so the buyer only ever signs in once.
    console.error(`[pay] checkout with existing session sid=${session.sid}: straight to hosted checkout`);
  } else {
    // A signed-out buyer signs in first and comes straight back to this same
    // checkout: the return address is the literal /api/pay/checkout path with
    // only the already-validated plan name, the validated failure reason (on a
    // retry) and the attempt id minted above carried through — never request
    // data (P51).
    try {
      await recordSiteEvent(env, "checkout_open", {
        reason: "login_required",
        checkout_id: checkoutId,
        ts: new Date().toISOString(),
        plan: tier.tier,
      });
    } catch { /* logging must never break the redirect */ }
    const returnTo = signInFailReason
      ? `/api/pay/checkout?plan=${plan}&sign_in=failed&reason=${signInFailReason}&co=${checkoutId}`
      : `/api/pay/checkout?plan=${plan}&co=${checkoutId}`;
    console.error(`[pay] no session: redirecting to Google sign-in, returnTo=${returnTo}`);
    return redirect(`/api/auth/google/start?returnTo=${encodeURIComponent(returnTo)}`, origin);
  }
  // The attempt id minted at entry becomes the order id (bound to the buyer
  // session, project, tier and amount below), so one id joins the audit chain
  // from buy_click through an expired unpaid order. A carried id is adopted
  // only when no order already holds it: a replayed or forged ?co= must never
  // collide with a persisted order and turn this route into a 5xx.
  let orderId = randomUUID();
  if (carriedCheckoutId) {
    const clash = await env.DB.prepare(`SELECT id FROM shipsite_orders WHERE id = ?1`).bind(carriedCheckoutId).first();
    if (!clash) orderId = carriedCheckoutId;
  }
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO shipsite_orders (id, project, store_id, mode, tier, period, amount_usd, currency, buyer_sid, buyer_email, status, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'pending', ?11, ?11)`,
  ).bind(orderId, ctx.project, ctx.storeId, ctx.mode, tier.tier, tier.period, tier.amountUsd, tier.currency, session.sid, session.email, now).run();
  // Creation failure retries once before giving up (owner funnel fix): the
  // first attempt often hits a momentary provider error, so the same order is
  // tried a second time; only a second failure sends the buyer to /pricing/
  // (with checkout=unavailable and the plan preserved), where the page's
  // retry link re-enters this checkout. Every attempt is logged with its
  // attempt number so the next owner test is diagnosable from the logs.
  let checkoutUrl = null;
  let sessionId = null;
  let createError = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    let checkout = null;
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
    } catch (error) {
      createError = String(error?.message ?? error);
      console.error(`[pay] checkout create attempt ${attempt} threw: ${createError} (order=${orderId})`);
    }
    checkoutUrl = checkout?.checkoutUrl ?? null;
    sessionId = checkout?.sessionId ?? null;
    if (checkoutUrl && sessionId) break;
    console.error(`[pay] checkout create attempt ${attempt} failed: no checkoutUrl/sessionId (order=${orderId})`);
    try {
      await recordSiteEvent(env, "checkout_create_attempt_failed", { attempt, order: orderId });
    } catch { /* logging must never break the redirect */ }
  }
  if (!checkoutUrl || !sessionId) {
    // The provider failure is classified into one fixed reason code so the
    // pricing page can tell the visitor exactly what happened — a persistent
    // store-approval problem (Waffo rejects live sessions until the store is
    // approved for production payments) is not "usually momentary". Only the
    // literal code travels in the redirect, never provider text (P51).
    const reason = /not approved for production/i.test(createError ?? "")
      ? "store_not_approved"
      : "create";
    try {
      await recordSiteEvent(env, "checkout_unavailable", { stage: "create", plan: tier.tier, order: orderId, reason });
    } catch { /* logging must never break the redirect */ }
    return redirect(`${PRICING_PATH}?checkout=unavailable&plan=${tier.tier}&reason=${reason}`, origin);
  }
  await env.DB.prepare(
    `UPDATE shipsite_orders SET provider_session_id = ?2, updated_at = ?3 WHERE id = ?1`,
  ).bind(orderId, sessionId, new Date().toISOString()).run();
  return redirect(checkoutUrl, origin);
}

// One shared atomic idempotent grant, keyed by store, mode and order. Both the
// verified return and the verified webhook land here. A one-time purchase is
// granted once (ON CONFLICT DO NOTHING); a subscription grant is EXTENDED by
// each renewal — the renewal webhook carries the same subscription order id,
// so the same key moves expires_at forward one period plus grace, and a stale
// event that would shorten the grant neither grants nor reports a purchase.
async function grantOrder(env, grant) {
  const key = `${grant.storeId}:${grant.mode}:${grant.orderId}`;
  const now = new Date().toISOString();
  if (grant.period) {
    const existing = await env.DB.prepare(
      `SELECT expires_at FROM shipsite_entitlements WHERE id = ?1`,
    ).bind(key).first().catch(() => null);
    if (existing?.expires_at && grant.expiresAt && existing.expires_at >= grant.expiresAt) return false;
    await env.DB.prepare(
      `INSERT INTO shipsite_entitlements (id, store_id, mode, order_id, tier, period, expires_at, amount_usd, currency, buyer_sid, buyer_email, granted_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
       ON CONFLICT (id) DO UPDATE SET period = excluded.period, expires_at = excluded.expires_at, granted_at = excluded.granted_at`,
    ).bind(key, grant.storeId, grant.mode, grant.orderId, grant.tier, grant.period, grant.expiresAt ?? null, grant.amountUsd, grant.currency, grant.buyerSid ?? null, grant.buyerEmail ?? null, now).run();
    await recordSiteEvent(env, "purchase", {
      offer: grant.tier,
      tier: grant.tier,
      amount_usd: Number(grant.amountUsd),
      currency: grant.currency,
      mode: grant.mode,
    }, grant.buyerSid ?? null);
    return true;
  }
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

// A settled subscription order: "active" (or "canceling" — paid to the end
// of its period). past_due is not settled access and is never granted.
const SUB_ACTIVE_STATUS = /^(active|canceling)$/i;

// A subscription order passes the same binding checks as a one-time order
// minus the amount: the subscription product itself carries the contract
// price (created from the same pricing contract), the currency is on the
// order. Store, mode, external id and settled status must still match.
function subscriptionOrderMatches(order, ctx, orderId) {
  if (!order || typeof order !== "object") return false;
  if (order.storeId !== ctx.storeId) return false;
  if (Boolean(order.testMode) !== (ctx.mode === "test")) return false;
  if (order.orderMerchantExternalId && order.orderMerchantExternalId !== orderId) return false;
  if (String(order.currency ?? "").toUpperCase() !== "USD") return false;
  return SUB_ACTIVE_STATUS.test(String(order.status ?? ""));
}

async function settleReturn(env, ctx, orderId, tier, session) {
  let order = null;
  const row = await env.DB.prepare(
    `SELECT provider_order_id, provider_session_id FROM shipsite_orders WHERE id = ?1 AND store_id = ?2 AND mode = ?3 AND tier = ?4`,
  ).bind(orderId, ctx.storeId, ctx.mode, tier.tier).first();
  if (isSubscriptionTier(tier)) {
    // Same retrieval as the one-time path: by the stored provider id first,
    // then by the merchant external id this site persisted before the
    // redirect. The grant runs one billing period plus grace (grantExpiryFor).
    if (row?.provider_order_id) {
      try { order = await fetchSubscriptionOrder(ctx, row.provider_order_id); } catch { order = null; }
    }
    if (!order) {
      try { order = await findSubscriptionOrderByExternalId(ctx, orderId); } catch { order = null; }
    }
    if (!order || !subscriptionOrderMatches(order, ctx, orderId)) return false;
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
      period: tier.period,
      expiresAt: grantExpiryFor(tier.period),
      buyerSid: session?.sid ?? null,
      buyerEmail: order.buyerEmail ?? session?.email ?? null,
    });
  }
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
  if (!orderId || !ctx.storeId || !(ctx.merchantId && ctx.privateKey)) return redirect(CHECKOUT_UNAVAILABLE_TARGET, origin);
  // The return's tier is the one the persisted order was created for — the
  // same lookup the webhook does. A constant here would settle a Plus return
  // against the report order row, or grant the wrong tier.
  let tier = null;
  try {
    const orderRow = await env.DB.prepare(
      `SELECT tier FROM shipsite_orders WHERE id = ?1 AND store_id = ?2`,
    ).bind(orderId, ctx.storeId).first();
    tier = (orderRow?.tier && (TIERS[orderRow.tier] ?? tierFor(orderRow.tier))) || null;
  } catch { tier = null; }
  if (!tier) return redirect(CHECKOUT_PENDING_TARGET, origin);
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
  // The tier is the one the persisted order was created for, looked up by the
  // merchant external id this site set at checkout — never guessed from the
  // event payload. An unknown order is never granted.
  let tier = null;
  try {
    const orderRow = orderId
      ? await env.DB.prepare(`SELECT tier FROM shipsite_orders WHERE id = ?1`).bind(orderId).first()
      : null;
    tier = (orderRow?.tier && TIERS[orderRow.tier]) || null;
  } catch { tier = null; }
  try {
    if (orderId && tier && isSubscriptionTier(tier) && /^subscription\.(activated|payment_succeeded|renewed|recovered)/i.test(type)) {
      // Subscription activations and renewals settle through the same
      // verified grant: the subscription order is retrieved server-side, its
      // bindings checked, and the grant extended one period plus grace. The
      // event-id dedupe above stops replays; canceling/canceled need no
      // action (the grant already runs to the period's end).
      let order = null;
      try { order = await fetchSubscriptionOrder(ctx, orderId); } catch { order = null; }
      const externalId = order?.orderMerchantExternalId ?? data.metadata?.shipsite_order_id ?? data.orderMetadata?.shipsite_order_id;
      if (!order && externalId && externalId !== orderId) {
        try { order = await findSubscriptionOrderByExternalId(ctx, externalId); } catch { order = null; }
      }
      const bound = externalId || orderId;
      if (order && subscriptionOrderMatches(order, ctx, bound)) {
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
          period: tier.period,
          expiresAt: grantExpiryFor(tier.period),
          buyerEmail: order.buyerEmail ?? data.buyerEmail ?? null,
        });
      }
    } else if (orderId && tier && /^order\.(completed|paid)|payment\.(succeeded|captured)/i.test(type)) {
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
      await recordSiteEvent(env, "refund", { offer: tier?.tier ?? "unknown", tier: tier?.tier ?? "unknown", amount_usd: Number(tier?.amountUsd ?? 0), mode: ctx.mode }, null);
    }
  } catch { /* a grant failure must not fail the webhook ack; the event is deduped */ }
  return json({ ok: true });
}

export async function entitlementFor(env, session) {
  if (!session) return null;
  try {
    // Only a grant still inside its period is a plan: an expired subscription
    // (the renewal never arrived) answers free again, while a one-time grant
    // (expires_at NULL) never lapses.
    return await env.DB.prepare(
      `SELECT tier, period, expires_at, granted_at FROM shipsite_entitlements WHERE (buyer_sid = ?1 OR buyer_email = ?2) AND (expires_at IS NULL OR expires_at > ?3) ORDER BY (expires_at IS NULL) DESC, granted_at DESC LIMIT 1`,
    ).bind(session.sid, session.email, new Date().toISOString()).first();
  } catch {
    return null;
  }
}

// GET /api/pay/plan — the visitor's plan as JSON, for every caller. Signed
// out, it answers the free plan; signed in with a settled purchase (the same
// lookup the tool area uses), it answers the report plan. The limits come
// from one place so the answer cannot drift from what checkout actually
// sells: the free tier runs 5 ranked matches, 20 runs a month, counted on
// the device (the server keeps no usage ledger — backend-contract.md), and
// the one-time report extends a run to the 12-match list, face analysis and
// the PDF report (pricing.md, monetization/1.3).
const PLAN_LIMITS = {
  free: { rankedMatches: FREE_MATCHES_PER_RUN, faceAnalysis: false, resultCard: true, pdfReport: false, watermarkFreeCard: false, runsPerMonth: FREE_RUNS_PER_MONTH, monthlyFullReports: 0 },
  report: { rankedMatches: 12, faceAnalysis: true, resultCard: true, pdfReport: true, quota: null, monthlyFullReports: 1 },
  plus: { rankedMatches: 12, faceAnalysis: true, resultCard: true, pdfReport: true, quota: null, monthlyFullReports: PLUS_REPORTS_PER_MONTH },
  "plus-annual": { rankedMatches: 12, faceAnalysis: true, resultCard: true, pdfReport: true, quota: null, monthlyFullReports: PLUS_REPORTS_PER_MONTH },
};

// How many deep reports this buyer can still open: a Plus grant counts
// against the calendar month, a one-time Full Report is one redemption for
// good ("pay once, keep the report" — the bought report stays theirs, the
// credit does not renew). Free visitors own none. The key is the buyer's
// email when the session has one, else the session id.
async function reportsRemainingFor(env, entitlement, session) {
  if (!entitlement) return 0;
  const key = session?.email ?? session?.sid;
  if (!key) return 0;
  const month = entitlement.tier === "report" ? "lifetime" : new Date().toISOString().slice(0, 7);
  try {
    const row = await env.DB.prepare(
      `SELECT uses FROM shipsite_report_uses WHERE buyer_key = ?1 AND month = ?2`,
    ).bind(key, month).first();
    const used = row?.uses ?? 0;
    return Math.max(0, (entitlement.tier === "report" ? 1 : PLUS_REPORTS_PER_MONTH) - used);
  } catch { return 0; }
}

// POST /api/pay/report/use — the tool debits one deep report when a signed-in
// buyer opens a 12-match result. The debit never goes below zero and never
// grants; a free or exhausted buyer gets a machine-readable refusal the tool
// turns into its limit notice.
export async function handleReportUse(request, env) {
  const ctx = paymentContext(env);
  if (!ctx.storeId) return json({ ok: false, error: "not_configured" }, 503);
  let session = null;
  try { session = await readSessionRow(env, request); } catch { session = null; }
  if (!session) return json({ ok: false, error: "sign_in_required" }, 401);
  const entitlement = await entitlementFor(env, session);
  if (!entitlement) return json({ ok: false, error: "free" }, 402);
  const remaining = await reportsRemainingFor(env, entitlement, session);
  if (remaining <= 0) return json({ ok: false, error: "exhausted", reportsRemaining: 0 }, 409);
  const key = session.email ?? session.sid;
  const month = entitlement.tier === "report" ? "lifetime" : new Date().toISOString().slice(0, 7);
  try {
    await env.DB.prepare(
      `INSERT INTO shipsite_report_uses (buyer_key, month, uses, updated_at) VALUES (?1, ?2, 1, ?3)
       ON CONFLICT (buyer_key, month) DO UPDATE SET uses = uses + 1, updated_at = excluded.updated_at`,
    ).bind(key, month, new Date().toISOString()).run();
  } catch { return json({ ok: false, error: "storage" }, 500); }
  const after = await reportsRemainingFor(env, entitlement, session);
  await recordSiteEvent(env, "report_use", { tier: entitlement.tier, remaining: after }, session.sid);
  return json({ ok: true, plan: entitlement.tier, reportsRemaining: after });
}

export async function handlePayPlan(request, env) {
  const ctx = paymentContext(env);
  let session = null;
  try { session = await readSessionRow(env, request); } catch { session = null; }
  const entitlement = await entitlementFor(env, session);
  const plan = entitlement && ctx.storeId ? entitlement.tier : "free";
  const paid = plan !== "free";
  return json({
    paid,
    plan,
    freeRunsRemaining: paid ? null : FREE_RUNS_PER_MONTH,
    fullReportOwned: plan === "report",
    plusActive: plan === "plus" || plan === "plus-annual",
    reportsRemaining: await reportsRemainingFor(env, entitlement, session),
    limits: PLAN_LIMITS[plan] ?? PLAN_LIMITS.free,
    // Every tier the contract sells, with its own limits — QA reads this map
    // so a benefit the pricing page promises must appear here with the
    // contract's number (monetization/1.3).
    plans: {
      free: {
        id: "free",
        name: "Free",
        amountUsd: 0,
        billingPeriod: "free",
        limits: {
          rankedMatchesPerRun: FREE_MATCHES_PER_RUN,
          faceAnalysis: false,
          pdfReport: false,
          watermarkFreeCard: false,
          runsPerMonth: FREE_RUNS_PER_MONTH,
          monthlyFullReports: 0,
        },
      },
      ...Object.fromEntries(Object.values(TIERS).map((tier) => [
        tier.tier,
        {
          id: tier.tier,
          name: tier.name,
          amountUsd: Number(tier.amountUsd),
          billingPeriod: tier.period,
          ...(tier.monthlyEquivalentUsd ? { monthlyEquivalentUsd: Number(tier.monthlyEquivalentUsd) } : {}),
          ...(tier.annualTierId ? { annualTierId: tier.annualTierId } : {}),
          limits: {
            rankedMatchesPerRun: PAID_MATCHES_PER_RUN,
            faceAnalysis: true,
            pdfReport: true,
            watermarkFreeCard: true,
            runsPerMonth: null,
            monthlyFullReports: isSubscriptionTier(tier) ? PLUS_REPORTS_PER_MONTH : 1,
          },
        },
      ])),
    },
  });
}
