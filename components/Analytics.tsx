"use client";
// The owner's analytics tags (lib/site-config.json "analyticsTags", kept
// current by Shipsite), loaded by the live page only. The component renders
// nothing on every build: on a production build its single effect reads the
// configured tags and appends each one's script to document.head, so no
// measurement script ships to a preview and no measurement id is hard-coded
// or stamped at build time.
//
// Every address this file names is one of the vendors' own bootstrap
// endpoints (gtag/js, gtm.js, clarity.ms/tag, the Cloudflare beacon) or one
// read from the config (Plausible's src). A cloudflareinsights script on the
// live page that no file here holds is Cloudflare's own injection — that is
// the platform's, not this site's, and nothing here removes it.
import { useEffect } from "react";
import siteConfig from "../lib/site-config.json";

type AnalyticsTags = {
  ga4?: string;
  clarity?: string;
  gtm?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string } | null;
};

export function Analytics(): null {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    const tags = (siteConfig as { analyticsTags?: AnalyticsTags }).analyticsTags;
    if (!tags) return;
    const w = window as any;
    if (w.__shipsiteAnalytics) return;
    w.__shipsiteAnalytics = true;

    const append = (src: string, attrs: Record<string, string> = {}) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      for (const [name, value] of Object.entries(attrs)) script.setAttribute(name, value);
      document.head.appendChild(script);
    };

    // Google Analytics 4.
    if (tags.ga4) {
      w.dataLayer = w.dataLayer || [];
      w.gtag = function () {
        w.dataLayer.push(arguments);
      };
      w.gtag("js", new Date());
      w.gtag("config", tags.ga4);
      append(`https://www.googletagmanager.com/gtag/js?id=${tags.ga4}`);
    }

    // Microsoft Clarity.
    if (tags.clarity) {
      w.clarity =
        w.clarity ||
        function () {
          (w.clarity.q = w.clarity.q || []).push(arguments);
        };
      append(`https://www.clarity.ms/tag/${tags.clarity}`);
    }

    // Google Tag Manager.
    if (tags.gtm) {
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      append(`https://www.googletagmanager.com/gtm.js?id=${tags.gtm}`);
    }

    // Cloudflare Web Analytics.
    if (tags.cloudflare) {
      append("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }),
      });
    }

    // Plausible (its script address comes from the config, never written here).
    const plausibleSrc = tags.plausible?.src;
    if (plausibleSrc) {
      const attrs: Record<string, string> = {};
      if (tags.plausible?.domain) attrs["data-domain"] = tags.plausible.domain;
      append(plausibleSrc, attrs);
    }
  }, []);
  return null;
}
