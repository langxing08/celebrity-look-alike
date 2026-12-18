"use client";

// The Full Report's call to action on /pricing/. This launch sells nothing:
// no payment keys are bound and GET /api/pay/status answers ready:false, so
// the link renders its coming-soon state — it keeps the checkout contract's
// href, data-shipsite-checkout and data-product, but stays disabled, never
// starts a checkout, and becomes the real purchase control only if
// /api/pay/status ever answers ready. The plan's price is stated beside it
// on the page and never changes with this state.
import { useEffect, useState } from "react";

const PLAN = "report";

export function ReportSoonAction({ soonLabel }: { soonLabel: string }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch("/api/pay/status", { headers: { accept: "application/json" }, cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => {
        if (alive) setReady(body?.ready === true);
      })
      .catch(() => {
        /* no answer — stay in the coming-soon state */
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
      {ready ? "Buy the Full Report — $9.99" : soonLabel}
    </a>
  );
}
