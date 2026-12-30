// The question guide: "who's my look alike celebrity?" — the direct
// question-and-try page. It renders through the same shared document shape
// as the other guides (the methodology page and the step-by-step guide), so
// it keeps the site's header, footer, type, palette and section components;
// the approved call to action runs the on-device generator on the homepage.
// No tool is embedded here and no new functionality is added.
import { Faq, Points, Section, inline } from "@/components/Layout";
import { SiteFooter, SiteHeader, SkipLink } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import raw from "@/content/whos-my-look-alike-celebrity.json";

type GuideSection = {
  id: string;
  title: string;
  body?: string;
  items?: { title: string; body: string }[];
};

type GuideContent = {
  h1: string;
  heroText: string;
  updated?: string;
  ctas?: { label: string; href: string; primary?: boolean }[];
  sections: GuideSection[];
  faq: { question: string; answer: string }[];
};

const content = raw as unknown as GuideContent;

const cta = content.ctas?.find((c) => c.primary) ?? content.ctas?.[0];

export default function WhosMyLookAlikeCelebrityPage() {
  return (
    <>
      <SkipLink config={siteConfig} />
      <SiteHeader config={siteConfig} currentPath="/whos-my-look-alike-celebrity/" />
      <main id="main">
        <Section id="whos-my-look-alike-celebrity-top" className="page-head">
          <h1>{content.h1}</h1>
          {content.heroText ? <p className="ss-lead">{inline(content.heroText)}</p> : null}
          {cta ? (
            <p className="ss-doc-cta">
              <a className="ss-primary-link" href={cta.href}>{cta.label}</a>
            </p>
          ) : null}
        </Section>

        <article className="doc-body">
          {content.sections.map((section) => (
            <Section key={section.id} id={section.id} title={section.title}>
              {section.body
                ? section.body
                    .split(/\n{2,}/)
                    .filter(Boolean)
                    .map((para, index) => <p key={index}>{inline(para)}</p>)
                : null}
              {section.items?.length ? (
                <Points
                  items={section.items.map((item) => ({ key: item.title, title: item.title, text: item.body }))}
                />
              ) : null}
            </Section>
          ))}
        </article>

        {content.faq.length ? (
          <Section id="common-questions" title="Common questions">
            <Faq items={content.faq} />
          </Section>
        ) : null}
        {content.updated ? (
          <p className="ss-updated">
            Last updated:{" "}
            <time dateTime={new Date(content.updated).toISOString().slice(0, 10)}>{content.updated}</time>.
          </p>
        ) : null}

        {cta ? (
          <Section id="try-the-match" band className="ss-closing">
            <div className="ss-closing-action">
              <a className="ss-primary ss-primary-link" href={cta.href}>{cta.label}</a>
            </div>
          </Section>
        ) : null}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
