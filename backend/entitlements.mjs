// /api/pay/plan and /api/pay/portal: what this visitor owns and manages.
// Entitlements come from the site's own D1 grant table — the same atomic,
// idempotent rows the checkout return and the webhook write — never from the
// browser. The free tier's 20-runs-a-month quota has no server ledger
// (backend-contract.md): the tool's local counter does the decrementing, and
// freeRunsRemaining here is the tier's allowance.
import {
  readSessionRow,
  TIERS,
  FREE_RUNS_PER_MONTH,
  PLUS_REPORTS_PER_MONTH,
} from "./tiers.mjs";
import { paymentContext, createCustomerPortalLink, cancelSubscriptionOrder } from "./waffo.mjs";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function redirect(path, origin) {
  return new Response(null, { status: 303, headers: { Location: new URL(path, origin).toString(), "Cache-Control": "no-store" } });
}

async function entitlementRows(env, session) {
  if (!session) return [];
  try {
    const { results } = await env.DB.prepare(
      `SELECT tier, period, expires_at, granted_at, order_id FROM shipsite_entitlements
       WHERE buyer_sid = ?1 OR (buyer_email IS NOT NULL AND buyer_email = ?2)
       ORDER BY granted_at DESC`,
    ).bind(session.sid, session.email).all();
    return results ?? [];
  } catch {
    return [];
  }
}

// What one set of grant rows means right now. plusActive needs an unexpired
// subscription grant; a Full Report owner keeps theirs for good (no expiry).
function planState(rows) {
  const now = Date.now();
  const active = (row) => !row.expires_at || new Date(row.expires_at).getTime() > now;
  const plusActive = rows.some((row) => (row.tier === "plus" || row.tier === "plus-annual") && active(row));
  const fullReportOwned = plusActive || rows.some((row) => row.tier === "report" && active(row));
  const plan = plusActive ? "plus" : fullReportOwned ? "report" : "free";
  const reportsRemaining = plusActive ? PLUS_REPORTS_PER_MONTH : fullReportOwned ? 1 : 0;
  return { plan, plusActive, fullReportOwned, reportsRemaining };
}

function tiersPayload() {
  return [
    { id: "free", name: "Free", amountUsd: 0, price_usd: 0, billingPeriod: "none" },
    ...Object.values(TIERS).map((tier) => ({
      id: tier.tier,
      name: tier.name,
      amountUsd: Number(tier.amountUsd),
      price_usd: Number(tier.amountUsd),
      billingPeriod: tier.period,
      ...(tier.period === "monthly"
        ? { annualPriceUsd: Number(TIERS["plus-annual"].amountUsd), annualTierId: tier.annualTierId }
        : {}),
      ...(tier.monthlyEquivalentUsd ? { monthlyEquivalentUsd: Number(tier.monthlyEquivalentUsd) } : {}),
    })),
  ];
}

export async function handlePayPlan(request, env) {
  const url = new URL(request.url);
  const session = await readSessionRow(env, request);
  const rows = await entitlementRows(env, session);
  const state = planState(rows);
  // ?session_id= — the checkout return's confirmation read: which tier that
  // provider session is bound to and whether it has settled. The mode is the
  // environment's, never a browser claim.
  const sessionId = url.searchParams.get("session_id");
  if (sessionId) {
    const mode = env.SHIPSITE_ENVIRONMENT === "production" ? "live" : "test";
    let row = null;
    try {
      row = await env.DB.prepare(
        `SELECT tier, status FROM shipsite_orders WHERE provider_session_id = ?1 AND mode = ?2`,
      ).bind(sessionId, mode).first();
    } catch {
      row = null;
    }
    return json({ status: row?.status ?? "unknown", plan: row?.tier ?? "free", paid: row?.status === "paid" });
  }
  return json({
    paid: state.plan !== "free",
    plan: state.plan,
    freeRunsRemaining: FREE_RUNS_PER_MONTH,
    fullReportOwned: state.fullReportOwned,
    plusActive: state.plusActive,
    reportsRemaining: state.reportsRemaining,
    limits: {
      rankedMatches: state.plan === "free" ? 5 : 12,
      faceAnalysis: state.plan !== "free",
      pdfReport: state.plan !== "free",
      watermarkFreeCard: state.plan !== "free",
      runsPerMonth: state.plan === "free" ? FREE_RUNS_PER_MONTH : null,
      monthlyFullReports: state.plusActive ? PLUS_REPORTS_PER_MONTH : state.plan === "report" ? 1 : 0,
    },
    tiers: tiersPayload(),
  });
}

// GET  /api/pay/portal — the buyer's plan page. Signed-out buyers are sent
// through sign-in and back (never an error); Plus subscribers can manage or
// cancel from here. The provider's own portal link is tried first; when the
// provider cannot mint one the page's own cancel control does the job
// server-side, and the page always renders — never raw JSON, never an error.
export async function handlePayPortal(request, env) {
  const url = new URL(request.url);
  const origin = url.origin;
  const ctx = paymentContext(env);
  const session = await readSessionRow(env, request);
  if (!session) {
    return redirect(`/api/auth/google/start?returnTo=${encodeURIComponent("/api/pay/portal")}`, origin);
  }
  const rows = await entitlementRows(env, session);
  const state = planState(rows);
  const now = Date.now();
  const plusRow = rows.find(
    (row) => (row.tier === "plus" || row.tier === "plus-annual") && row.expires_at && new Date(row.expires_at).getTime() > now,
  );

  let portalUrl = null;
  let providerOrder = null;
  if (plusRow) {
    if (ctx.storeId && ctx.merchantId) {
      try {
        const link = await createCustomerPortalLink(ctx, { storeId: ctx.storeId, buyerIdentity: session.email });
        portalUrl = link?.portalUrl ?? null;
      } catch {
        portalUrl = null;
      }
    }
    if (plusRow.order_id) {
      try {
        providerOrder = await env.DB.prepare(
          `SELECT provider_order_id FROM shipsite_orders WHERE id = ?1`,
        ).bind(plusRow.order_id).first();
      } catch {
        providerOrder = null;
      }
    }
  }

  // POST = the page's own cancel control. Cancelling keeps access to the end
  // of the paid period (the grant's expiry already runs one period); the
  // provider order is cancelled so no renewal webhook can extend it.
  let cancelOutcome = null;
  if (request.method === "POST" && plusRow && providerOrder?.provider_order_id && ctx.merchantId) {
    try {
      await cancelSubscriptionOrder(ctx, providerOrder.provider_order_id);
      cancelOutcome = "cancelled";
    } catch {
      cancelOutcome = "failed";
    }
  }

  const plusEnds = plusRow?.expires_at ? new Date(plusRow.expires_at) : null;
  const endsLabel = plusEnds
    ? plusEnds.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    : "";
  const planLabel =
    state.plan === "plus" ? "Lookalike Plus" : state.plan === "report" ? "Full Report" : "Free";

  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
  return new Response(
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Your plan — Celebrity Look Alike</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #faf6ef; color: #2b0f18; font-family: "Public Sans", system-ui, sans-serif; line-height: 1.55; }
  main { max-width: 34rem; margin: 0 auto; padding: 3rem 1.25rem 4rem; }
  h1 { font-family: "Young Serif", Georgia, serif; font-weight: 400; font-size: 2rem; margin: 0 0 .5rem; }
  p { margin: .5rem 0 1.25rem; }
  .plan { background: #fff; border: 1px solid #e4d6c3; border-radius: 14px; padding: 1.25rem 1.4rem; margin: 0 0 1.5rem; }
  .plan h2 { font-size: 1.15rem; margin: 0 0 .35rem; }
  .plan p { margin: .25rem 0 0; color: #5b4636; }
  button, .btn { display: inline-block; border-radius: 999px; padding: .7rem 1.5rem; font: inherit; font-weight: 600; text-decoration: none; cursor: pointer; }
  button { background: #8c2f39; color: #fff; border: 1px solid #8c2f39; }
  button:hover { background: #74252e; }
  .btn { background: #fff; color: #8c2f39; border: 1px solid #8c2f39; }
  .row { display: flex; gap: .75rem; flex-wrap: wrap; margin-top: 1.25rem; }
  .note { font-size: .9rem; color: #5b4636; }
  .ok { color: #1d6b3f; font-weight: 600; }
  .err { color: #8c2f39; font-weight: 600; }
</style>
</head>
<body>
<main>
<h1>Your plan</h1>
<p>Signed in as ${esc(session.email)}.</p>
<div class="plan">
  <h2>${esc(planLabel)}</h2>
  ${state.plan === "plus"
    ? `<p>Four full face reports a month, every match in the library, and share cards without the site mark.</p>
       <p class="note">Next renewal: ${esc(endsLabel)}.</p>`
    : state.plan === "report"
      ? `<p>One-time purchase — yours to keep. Twelve ranked matches, the face analysis panel and the printable report.</p>`
      : `<p>You are on the free plan: five ranked matches a run, twenty runs a month, no account needed.</p>`}
</div>
${cancelOutcome === "cancelled"
  ? `<p class="ok">Lookalike Plus is cancelled. It stays active until ${esc(endsLabel)} — nothing more will be charged.</p>`
  : ""}
${cancelOutcome === "failed"
  ? `<p class="err">The cancellation could not complete just now. Try again, or reach us on the contact page.</p>`
  : ""}
${state.plan === "plus"
  ? `<div class="row">
      ${portalUrl ? `<a class="btn" href="${esc(portalUrl)}" rel="noopener">Manage billing at the payment provider</a>` : ""}
      <form method="post" action="/api/pay/portal"><button type="submit">Cancel Lookalike Plus</button></form>
     </div>
     <p class="note">Cancelling keeps your plan until ${esc(endsLabel)}. To refund a charge instead, see the <a href="/refund/">refund policy</a>.</p>`
  : ""}
<p class="row">
  <a href="/">Back to the match</a>
  ${state.plan === "free" ? ` · <a href="/pricing/">See the paid plans</a>` : ""}
  · <a href="/contact/">Contact us</a>
</p>
</main>
</body>
</html>`,
    {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex, nofollow",
      },
    },
  );
}
