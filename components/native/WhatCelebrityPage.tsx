// /what-celebrity-do-i-look-like/ — a long-tail variant page: the same
// matching engine as the home page, framed for this exact question. Its words
// render as approved in content/what-celebrity-do-i-look-like.json; nothing
// here rewrites, adds or hides copy. The example-result section sits beside
// the site's own demo-pipeline result card.

import { Closing, Faq, HeroTool, Points, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader, SkipLink } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import CelebrityMatchTool from "./CelebrityMatchTool";
import ExampleResultCard from "./ExampleResultCard";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

export default function WhatCelebrityPage({ content }: NativeRouteProps) {
  const t = uiStringsFor("en");
  // The closing section's words feed the Closing; the rest render in order.
  const closing = content.sections.find((s) => s.id === "get-your-result");
  const body = content.sections.filter((s) => s.id !== "get-your-result");

  return (
    <>
      <SkipLink config={siteConfig} />
      <SiteHeader config={siteConfig} currentPath="/what-celebrity-do-i-look-like/" />
      <main id="main">
        <HeroTool id="start" title={content.h1} intro={content.heroText}>
          <CelebrityMatchTool t={t} siteName="Celebrity Look Alike" siteUrl={SITE_URL} />
        </HeroTool>

        {body.map((section) => (
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            lead={section.body}
            aside={section.id === "example-result" ? <ExampleResultCard siteName="Celebrity Look Alike" siteUrl={SITE_URL} /> : undefined}
          >
            {section.items?.length
              ? <Points items={section.items.map((item) => ({ key: item.title, title: item.title, text: item.body }))} />
              : null}
          </Section>
        ))}

        {content.faq?.length ? (
          <Section id="faq" title={t.faqTitle}>
            <Faq items={content.faq} />
          </Section>
        ) : null}

        {closing ? (
          <Closing
            id={closing.id}
            title={closing.title}
            line={closing.body}
            action={<a className="ss-primary ss-primary-link" href="#start">{t.primaryReady}</a>}
          />
        ) : null}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
