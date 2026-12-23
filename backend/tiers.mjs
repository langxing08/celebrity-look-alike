// The pricing contract's tiers (pricing.md §7): the free match, the one-time
// $9.99 Full Report and the Lookalike Plus subscription ($4.99 a month or
// $39.99 a year — about $3.33 a month, 33% off the monthly price). One source
// of truth for "what do we sell", shared by the checkout, the webhook, the
// entitlement plan and the portal, so no page can drift from the contract (P52).
export const TIERS = {
  report: {
    tier: "report",
    name: "Full Report",
    period: "onetime",
    amountUsd: "9.99",
    currency: "USD",
    productVar: "WAFFO_PRODUCT_REPORT",
    // Documented alias so both checkout URLs keep working; the canonical tier
    // id stays "report" — the one the live buy links already carry.
    alias: "full_report",
  },
  plus: {
    tier: "plus",
    name: "Lookalike Plus",
    period: "monthly",
    amountUsd: "4.99",
    currency: "USD",
    productVar: "WAFFO_PRODUCT_PLUS_MONTHLY",
    annualTierId: "plus-annual",
  },
  "plus-annual": {
    tier: "plus-annual",
    name: "Lookalike Plus (annual)",
    period: "yearly",
    amountUsd: "39.99",
    currency: "USD",
    productVar: "WAFFO_PRODUCT_PLUS_YEARLY",
    alias: "plus_annual",
    monthlyEquivalentUsd: "3.33",
  },
};

// Resolves a checkout's ?plan= value. Unknown names return null — the caller
// redirects to pricing's retry notice instead of silently selling something
// the visitor did not ask for.
export function tierFor(plan) {
  const name = String(plan ?? "").trim().toLowerCase();
  if (TIERS[name]) return TIERS[name];
  for (const tier of Object.values(TIERS)) {
    if (tier.alias === name) return tier;
  }
  return null;
}

// Paid-plan limits in the contract's numbers. The free tier's 20 runs a month
// are counted in the visitor's browser only — the server keeps no usage
// ledger (backend-contract.md) — so freeRunsRemaining below is the tier's
// allowance and the tool's own local counter does the honest decrementing.
export const FREE_RUNS_PER_MONTH = 20;
export const FREE_MATCHES_PER_RUN = 5;
export const PAID_MATCHES_PER_RUN = 12;
export const PLUS_REPORTS_PER_MONTH = 4;

// A subscription grant runs one period plus a grace margin, so a slightly
// late renewal webhook never drops a paying subscriber mid-cycle. One-time
// grants never lapse (null).
export function grantExpiryFor(period, from = new Date()) {
  const days = period === "yearly" ? 371 : period === "monthly" ? 32 : 0;
  if (!days) return null;
  return new Date(from.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}

export function isSubscriptionTier(tier) {
  return tier?.period === "monthly" || tier?.period === "yearly";
}

// Session lookup shared by the commerce routes (checkout, plan, portal): the
// site's own shipsite_session cookie, valid until its stored expiry.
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
