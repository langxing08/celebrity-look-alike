// The home page: the tool is the first screen (the approved comp), the
// page's own copy follows it in content order. The how-it-works section
// lives inside the tool's rail, as the route composition places it.

import { Closing, Faq, HeroTool, Points, Section, inline } from "@/components/Layout";
import { SiteFooter, SiteHeader, SkipLink } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import CelebrityMatchTool from "./CelebrityMatchTool";
import { uiStringsFor } from "@/lib/ui-strings";
import raw from "@/content/home.json";

type SectionRow = {
  id: string;
  title: string;
  body?: string;
  items?: { title: string; body: string }[];
  steps?: { title: string; body: string }[];
};

type HomeContent = {
  h1: string;
  heroText: string;
  ctas: { label: string; href: string; primary?: boolean }[];
  sections: SectionRow[];
  faq: { question: string; answer: string }[];
};

const content = raw as unknown as HomeContent;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

export default function HomePage() {
  const t = uiStringsFor("en");
  const how = content.sections.find((s) => s.id === "how-it-works");
  const body = content.sections.filter((s) => s.id !== "how-it-works" && s.id !== "faq" && s.id !== "start");
  const faqSection = content.sections.find((s) => s.id === "faq");
  const closing = content.sections.find((s) => s.id === "start");
  const primaryCta = content.ctas.find((c) => c.primary) ?? content.ctas[0];
  const quietCta = content.ctas.find((c) => !c.primary);

  return (
    <>
      <SkipLink config={siteConfig} />
      <SiteHeader config={siteConfig} currentPath="/" />
      <main id="main">
        <HeroTool
          id="start"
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
          <CelebrityMatchTool
            t={t}
            siteName="Celebrity Look Alike"
            siteUrl={SITE_URL}
            rail={
              how ? (
                <div className="ss-rail-steps" id={how.id}>
                  <h3 className="ss-rail-title">{how.title}</h3>
                  <ol className="ss-steps">
                    {how.steps?.map((s) => (
                      <li key={s.title}>
                        <span className="ss-step-title">{s.title}</span>
                        <p className="ss-step-body">{s.body}</p>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null
            }
          />
        </HeroTool>

        {body.map((section) => {
          if (section.id === "faq") return null;
          return (
            <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
              {section.items?.length
                ? <Points items={section.items.map((item) => ({ key: item.title, title: item.title, text: item.body }))} />
                : null}
            </Section>
          );
        })}

        {faqSection ? (
          <Section id="faq" title={faqSection.title} lead={faqSection.body}>
            <Faq items={content.faq} />
          </Section>
        ) : null}

        {closing ? (
          <Closing
            title={closing.title}
            line={closing.body}
            action={
              <a className="ss-primary ss-primary-link" href="#start">{primaryCta.label}</a>
            }
          />
        ) : null}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
