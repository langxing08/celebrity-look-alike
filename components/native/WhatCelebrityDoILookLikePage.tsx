// The what-celebrity-do-i-look-like page: the same shipped celebrity-match
// engine as the homepage and /face-similarity-test/, preset for the
// "what celebrity do I look like" question — tool first, approved copy after.

import { Faq, HeroTool, Points, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader, SkipLink } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import CelebrityMatchTool from "./CelebrityMatchTool";
import { uiStringsFor } from "@/lib/ui-strings";
import raw from "@/content/what-celebrity-do-i-look-like.json";

type SectionRow = {
  id: string;
  title: string;
  body?: string;
  items?: { title: string; body: string }[];
};

type WhatCelebrityContent = {
  h1: string;
  heroText: string;
  sections: SectionRow[];
  faq: { question: string; answer: string }[];
};

const content = raw as unknown as WhatCelebrityContent;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

export default function WhatCelebrityDoILookLikePage() {
  const t = uiStringsFor(siteConfig.language);

  return (
    <>
      <SkipLink config={siteConfig} />
      <SiteHeader config={siteConfig} currentPath="/what-celebrity-do-i-look-like/" />
      <main id="main">
        <HeroTool id="start" title={content.h1} intro={content.heroText}>
          <CelebrityMatchTool t={t} siteName={siteConfig.brandName} siteUrl={SITE_URL} />
        </HeroTool>

        {content.sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
            {section.items?.length
              ? <Points items={section.items.map((item) => ({ key: item.title, title: item.title, text: item.body }))} />
              : null}
          </Section>
        ))}

        {content.faq.length ? (
          <Section id="faq" title="Common questions">
            <Faq items={content.faq} />
          </Section>
        ) : null}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
