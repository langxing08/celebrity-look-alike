// The face-attractiveness-test page: the site's shipped celebrity-match engine
// as this page's own preset — the tool is the first screen (the page's copy
// says "the tool at the top of this page"), the approved copy follows it in
// content order. No new tool: the same component reads the same facial
// landmarks; this page presents the symmetry and proportion readings it gives.

import { Faq, HeroTool, Points, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader, SkipLink } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import CelebrityMatchTool from "./CelebrityMatchTool";
import { uiStringsFor } from "@/lib/ui-strings";
import raw from "@/content/face-attractiveness-test.json";

type SectionRow = {
  id: string;
  title: string;
  body?: string;
  items?: { title: string; body: string }[];
};

type FaceAttractivenessContent = {
  h1: string;
  heroText: string;
  sections: SectionRow[];
  faq: { question: string; answer: string }[];
};

const content = raw as unknown as FaceAttractivenessContent;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

export default function FaceAttractivenessTestPage() {
  const t = uiStringsFor(siteConfig.language);

  return (
    <>
      <SkipLink config={siteConfig} />
      <SiteHeader config={siteConfig} currentPath="/face-attractiveness-test/" />
      <main id="main">
        <HeroTool id="start" title={content.h1} intro={content.heroText}>
          <CelebrityMatchTool
            t={t}
            siteName={siteConfig.brandName}
            siteUrl={SITE_URL}
            variant="attractiveness"
          />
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
