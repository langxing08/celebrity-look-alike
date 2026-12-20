"use client";

// The result-state offer beside the ranked match list (the funnel's result
// moment): the OfferCard for the paid Full Report, shown to a signed-out
// visitor only. Conversion wiring, nothing else:
//   - price_view — the existing paywall-shown funnel event — fires once per
//     result, when the card actually becomes visible;
//   - checkout_start fires when the card's buy button is clicked.
// A signed-in visitor (and the moments before the shared account read
// answers) sees nothing, so the free path never changes.
import { useEffect, useRef, type MouseEvent } from "react";
import { OfferCard, type PaywallOffer } from "@/components/Paywall";
import { useAccount } from "@/components/AccountArea";
import { track } from "@/lib/shipsite-events";

// The pricing contract's one tier (pricing.md §7): id "report" so the card's
// mark reads data-shipsite-offer="report" and checkoutOffer keeps the href
// exactly the contract's checkout link, /api/pay/checkout?plan=report.
const OFFER: PaywallOffer = {
  id: "report",
  tierId: "report",
  button: "Unlock the full report — $9.99",
  terms: "One-time purchase — pay once, keep the report.",
  href: "/api/pay/checkout?plan=report",
};

export function ResultOfferCard({ runKey }: { runKey: string }) {
  const account = useAccount();
  const holderRef = useRef<HTMLDivElement | null>(null);
  const seenFor = useRef<string | null>(null);

  const show = account.status === "signed-out";

  useEffect(() => {
    if (!show) return;
    const holder = holderRef.current;
    if (!holder) return;
    const emit = () => {
      if (seenFor.current === runKey) return;
      seenFor.current = runKey;
      track("price_view", { where: "result", moment: "result", offer_id: "report", tier: "report" });
    };
    if (typeof IntersectionObserver !== "function") {
      emit();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          emit();
          observer.disconnect();
        }
      },
      { threshold: 0.4 },
    );
    observer.observe(holder);
    return () => observer.disconnect();
  }, [show, runKey]);

  if (!show) return null;

  // The click bubbles from the card's own checkout anchor (data-shipsite-cta
  // from OfferCard's Checkout). Navigation proceeds — the Worker builds the
  // hosted checkout; this only counts the step.
  const onCtaClick = (event: MouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement | null)?.closest?.("a[data-shipsite-cta]")) {
      // The anchor navigates on its own; a blocked or failed analytics call
      // must never interfere with the click, so the track is guarded.
      try {
        track("checkout_start", { where: "result", moment: "result", offer_id: "report", tier: "report" });
      } catch {
        // Analytics is best-effort: the click proceeds either way.
      }
    }
  };

  return (
    <div ref={holderRef} data-shipsite-paywall-slot="result" onClickCapture={onCtaClick}>
      <OfferCard
        moment="result"
        offer={OFFER}
        title="Want the full face analysis, not just the ranked list?"
        bullets={[
          "Every facial metric measured and explained",
          "What the numbers mean for your features",
          "Your strongest feature, called out",
        ]}
        workaround="The ranked match list stays free."
      />
    </div>
  );
}
