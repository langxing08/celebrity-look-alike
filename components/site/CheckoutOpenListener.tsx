"use client";

// The conversion funnel's checkout_open event (owner conversion fix
// orq_r1wxsq041a): fired the moment a visitor clicks any paid-checkout button
// ("Buy the Full Report", "Unlock the full report" — every anchor carrying
// data-shipsite-checkout), BEFORE the browser navigates to /api/pay/checkout.
//
// Safety contract, unchanged from the plain-anchor fix (orq_r1t2p2jija): the
// click itself is never touched — this runs in a capture-phase listener, the
// send is best-effort (navigator.sendBeacon, else fetch keepalive) and every
// step is guarded, so a blocked or failed analytics call can never block the
// click or the navigation.
//
// The event carries a stable anonymous checkout id: one per browser tab
// session, a random UUID in sessionStorage — it identifies the checkout
// attempt (never the person), so buy_click rows can be tied together and
// expired unpaid checkouts audited later (orq_r1ufward1m). The Worker's
// checkout_open rows carry the same-shaped id bound to the persisted order.
import { useEffect } from "react";

const ENDPOINT = "/api/_site/events";
const ID_KEY = "shipsite_checkout_id";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function stableCheckoutId(): string {
  try {
    const stored = sessionStorage.getItem(ID_KEY);
    if (stored && UUID.test(stored)) return stored;
    const fresh = crypto.randomUUID();
    sessionStorage.setItem(ID_KEY, fresh);
    return fresh;
  } catch {
    return crypto.randomUUID();
  }
}

function send(payload: unknown): void {
  const body = JSON.stringify(payload);
  if (typeof navigator.sendBeacon === "function") {
    if (navigator.sendBeacon(ENDPOINT, new Blob([body], { type: "application/json" }))) return;
  }
  fetch(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    keepalive: true,
    cache: "no-store",
  }).catch(() => {
    /* best-effort: analytics failure never affects the click */
  });
}

export function CheckoutOpenListener() {
  useEffect(() => {
    const onCaptureClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.("a[data-shipsite-checkout]");
      // A not-yet-operational checkout control (no payment keys yet) suppresses
      // its own navigation; it is not a checkout entry, so it is not counted.
      if (!anchor || anchor.getAttribute("aria-disabled") === "true") return;
      try {
        send({
          name: "checkout_open",
          path: window.location.pathname,
          props: {
            step: "buy_click",
            entered: true,
            checkout_id: stableCheckoutId(),
            ts: new Date().toISOString(),
            offer: anchor.getAttribute("data-product") ?? null,
            where: anchor.getAttribute("data-shipsite-moment") ?? null,
          },
        });
      } catch {
        /* analytics failure must never block the click */
      }
    };
    document.addEventListener("click", onCaptureClick, { capture: true });
    return () => document.removeEventListener("click", onCaptureClick, { capture: true });
  }, []);
  return null;
}
