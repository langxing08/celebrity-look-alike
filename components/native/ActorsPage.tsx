// /celebrity-look-alike-actors/ — the actor variant of the site's
// celebrity-match stage card: the same shipped engine, preset to the actors
// library (the ranked list draws only from actors), tool first, approved
// copy after.

import { Closing, Faq, HeroTool, Points, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader, SkipLink } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import CelebrityMatchTool from "./CelebrityMatchTool";
import { uiStringsFor } from "@/lib/ui-strings";
import raw from "@/content/celebrity-look-alike-actors.json";

type SectionRow = {
  id: string;
  title: string;
  body?: string;
  items?: { title: string; body: string }[];
};

type ActorsContent = {
  h1: string;
  heroText: string;
  ctas?: { label: string; href: string; primary?: boolean }[];
  sections: SectionRow[];
  faq: { question: string; answer: string }[];
};

const content = raw as unknown as ActorsContent;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

export default function ActorsPage() {
  const t = uiStringsFor(siteConfig.language);
  const primaryCta = content.ctas?.find((c) => c.primary) ?? content.ctas?.[0];
  const quietCta = content.ctas?.find((c) => !c.primary);

  // "try-actors" is not a reading section: it closes the page with the
  // tool's own verb and a link back to the tool. The "faq" section's title
  // and lead carry the FAQ block.
  const closing = content.sections.find((section) => section.id === "try-actors");
  const faqSection = content.sections.find((section) => section.id === "faq");
  const sections = content.sections.filter(
    (section) => section.id !== "try-actors" && section.id !== "faq",
  );

  return (
    <>
      <SkipLink config={siteConfig} />
      <SiteHeader config={siteConfig} currentPath="/celebrity-look-alike-actors/" />
      <main id="main">
        <HeroTool
          id="actor-match"
          title={content.h1}
          intro={
            <>
              {content.heroText}
              {quietCta ? (
                <>
                  {" "}
                  <a className="ss-quiet-link" href={quietCta.href}>{quietCta.label}</a>
                </>
              ) : null}
            </>
          }
        >
          <CelebrityMatchTool t={t} siteName={siteConfig.brandName} siteUrl={SITE_URL} library="actors" />
        </HeroTool>

        {sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
            {section.items?.length ? (
              <Points
                items={section.items.map((item) => ({ key: item.title, title: item.title, text: item.body }))}
              />
            ) : null}
          </Section>
        ))}

        {content.faq.length ? (
          <Section id="faq" title={faqSection?.title ?? "Common questions"} lead={faqSection?.body}>
            <Faq items={content.faq} />
          </Section>
        ) : null}

        {closing ? (
          <Closing
            id={closing.id}
            title={closing.title}
            line={closing.body}
            action={
              <a className="ss-primary ss-primary-link" href="#actor-match">
                {primaryCta ? primaryCta.label : t.primaryReady}
              </a>
            }
          />
        ) : null}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
