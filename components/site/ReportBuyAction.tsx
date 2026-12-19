"use client";

// The Full Report's call to action on /pricing/. Checkout is live, so the
// link always reads as the purchase control it is: it keeps the checkout
// contract's href, data-shipsite-checkout and data-product. Until
// GET /api/pay/status answers ready:true (no payment keys bound) the link
// stays non-operational — aria-disabled, click suppressed — so it never
// starts a checkout; it becomes fully active the moment status answers
// ready. The plan's price is stated beside it on the page and never changes
// with this state.
import { useEffect, useState } from "react";

const PLAN = "report";
const LABEL = "Buy the Full Report — $9.99";

export function ReportBuyAction() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch("/api/pay/status", { headers: { accept: "application/json" }, cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => {
        if (alive) setReady(body?.ready === true);
      })
      .catch(() => {
        /* no answer — stay non-operational */
      });
    return () => {
      alive = false;
    };
  }, []);
  return (
      // The paid plan's card is the funnel's paywall (selling-funnel contract:
      // the offer the visitor can buy carries data-shipsite-paywall, so seeing
      // it is counted as the "saw a paywall" step). The marks sit on this
      // control because it is the one element of the paid card this component
      // renders; Layout's PlanCard takes no extra attributes.
      <a
        className="ss-primary-link"
        href={`/api/pay/checkout?plan=${PLAN}`}
        data-shipsite-paywall
        data-shipsite-moment="result"
        data-shipsite-offer={PLAN}
        data-shipsite-checkout
        data-product={PLAN}
      aria-disabled={ready ? undefined : "true"}
      onClick={ready ? undefined : (event) => event.preventDefault()}
    >
      {LABEL}
    </a>
  );
}
