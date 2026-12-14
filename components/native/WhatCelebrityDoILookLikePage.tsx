// The what-celebrity-do-i-look-like page: the same shipped celebrity-match
// engine as the homepage and /face-similarity-test/, preset for the
// "what celebrity do I look like" question — tool first, approved copy after.

import { Closing, Faq, HeroTool, inline, Points, Section } from "@/components/Layout";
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
  paras?: string[];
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

  // "your-turn" is not a reading section: it closes the page after the FAQ
  // with the tool's own verb and a link back to the tool at #start.
  const closing = content.sections.find((section) => section.id === "after-your-result");
  const sections = content.sections.filter((section) => section.id !== "after-your-result");

  return (
    <>
      <SkipLink config={siteConfig} />
      <SiteHeader config={siteConfig} currentPath="/what-celebrity-do-i-look-like/" />
      <main id="main">
        <HeroTool id="find-your-match" title={content.h1} intro={content.heroText}>
          <CelebrityMatchTool t={t} siteName={siteConfig.brandName} siteUrl={SITE_URL} />
        </HeroTool>

        {sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
            {section.items?.length
              ? (
                <Points
                  items={section.items.map((item) => ({ key: item.title, title: item.title, text: item.body }))}
                />
              )
              : null}
            {section.paras?.map((para, index) => (
              <p key={index} id={section.id === "how-the-match-is-made" && index === 0 ? "your-photo-stays-yours" : undefined}>
                {inline(para)}
              </p>
            ))}
          </Section>
        ))}

        {content.faq.length ? (
          <Section id="faq" title="Common questions">
            <Faq items={content.faq} />
          </Section>
        ) : null}

        {closing ? (
          <Closing
            id={closing.id}
            title={closing.title}
            line={closing.body}
            action={
              <a className="ss-primary ss-primary-link" href="#find-your-match">{t.choose}</a>
            }
          />
        ) : null}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
