// The about page: the SEO trust page the owner asked for. Content only — no
// tool, no sign-in, no price of its own. It is drawn in the same family as
// /how-does-celebrity-look-alike-work/: page head, prose sections in the
// doc-body article, common questions, then the approved call to action into
// the generator. Every word comes from content/about.json as written.
import { Faq, Points, Section, inline } from "@/components/Layout";
import { SiteFooter, SiteHeader, SkipLink } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import raw from "@/content/about.json";

type AboutSection = {
  id: string;
  title: string;
  body?: string;
  items?: { title: string; body: string }[];
};
type AboutContent = {
  h1: string;
  heroText: string;
  updated?: string;
  ctas?: { label: string; href: string; primary?: boolean }[];
  sections: AboutSection[];
  faq: { question: string; answer: string }[];
};

const content = raw as unknown as AboutContent;

const cta = content.ctas?.find((c) => c.primary) ?? content.ctas?.[0];

export default function AboutPage() {
  return (
    <>
      <SkipLink config={siteConfig} />
      <SiteHeader config={siteConfig} currentPath="/about/" />
      <main id="main">
        <Section id="about-top" className="page-head">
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
            <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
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
          <Section id="try-the-generator" band className="ss-closing">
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
