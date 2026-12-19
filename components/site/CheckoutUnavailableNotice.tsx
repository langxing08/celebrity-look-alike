"use client";

// Rendered on /pricing/ when the checkout could not be opened
// (/api/pay/checkout redirects back here with ?checkout=unavailable, the
// plan preserved). The visitor gets one short notice and a single retry
// link back into the same checkout instead of a dead end. Static export
// means the query string is read client-side only.
import { useEffect, useState } from "react";

export function CheckoutUnavailableNotice() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    setShow(new URLSearchParams(window.location.search).get("checkout") === "unavailable");
  }, []);
  if (!show) return null;
  return (
    <div role="status">
      <p className="ss-hint">
        Secure checkout could not be opened just now — this is usually momentary. You can try again:
      </p>
      <p className="ss-doc-cta">
        <a className="ss-primary-link" href="/api/pay/checkout?plan=report">Try checkout again — Full Report, $9.99</a>
      </p>
    </div>
  );
}
