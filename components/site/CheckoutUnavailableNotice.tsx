"use client";

// Rendered on /pricing/ when a hop on the buy path failed and the buyer was
// redirected here with the plan preserved. Two distinct query markers keep
// the hops tellable: ?sign_in=failed&reason=X means the Google sign-in hop
// failed (the preserved returnTo re-ran the buyer into checkout once before
// giving up); ?checkout=unavailable means checkout creation itself failed
// after a successful sign-in. Either way the visitor gets one short notice
// naming which hop failed and a single retry link straight back into
// /api/pay/checkout?plan=report instead of a dead end. Static export means
// the query string is read client-side only.
import { useEffect, useState } from "react";

export function CheckoutUnavailableNotice() {
  const [show, setShow] = useState<"none" | "sign_in" | "checkout" | "checkout_store">("none");
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("sign_in") === "failed") setShow("sign_in");
    else if (params.get("checkout") === "unavailable") {
      setShow(params.get("reason") === "store_not_approved" ? "checkout_store" : "checkout");
    }
  }, []);
  if (show === "none") return null;
  return (
    <div role="status">
      <p className="ss-hint">
        {show === "sign_in"
          ? "Google sign-in did not complete, so checkout could not start. You can try again:"
          : show === "checkout_store"
            ? "Checkout isn't open yet: our payment provider hasn't switched this store on for live payments. Nothing was charged. Please try again later:"
            : "Secure checkout could not be opened just now — this is usually momentary. You can try again:"}
      </p>
      <p className="ss-doc-cta">
        <a className="ss-primary-link" href="/api/pay/checkout?plan=report">Try checkout again — Full Report, $9.99</a>
      </p>
    </div>
  );
}
