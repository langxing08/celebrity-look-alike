// The legal pages' shared renderer. The three documents (privacy, terms,
// cookies) are drawn the same way — one calm reading column, the sections in
// the approved order, each fact once, and the way back to the tool at the
// top — so one function carries that shape and each page stays its own
// component. Copy comes whole from content/*.json; links inside bodies are
// rendered by the kit's inline().
import { Faq, Points, Section, inline } from "@/components/Layout";
import { SiteFooter, SiteHeader, SkipLink } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";

export type LegalSection = {
  id: string;
  title: string;
  body?: string;
  items?: { title: string; body: string }[];
};

export type LegalContent = {
  h1: string;
  updated?: string;
  heroText?: string;
  ctas?: { label: string; href: string; primary?: boolean }[];
  sections: LegalSection[];
  faq?: { question: string; answer: string }[];
};

function paragraphs(body: string | undefined) {
  if (!body) return null;
  return body
    .split(/\n{2,}/)
    .filter(Boolean)
    .map((para, index) => <p key={index}>{inline(para)}</p>);
}

export function LegalPage({ content, route }: { content: LegalContent; route: string }) {
  const cta = content.ctas?.find((c) => c.primary) ?? content.ctas?.[0];
  const topId = `${route.replace(/\//g, "")}-top`;
  return (
    <>
      <SkipLink config={siteConfig} />
      <SiteHeader config={siteConfig} currentPath={route} />
      <main id="main">
        <Section id={topId} className="page-head">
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
              {paragraphs(section.body)}
              {section.items?.length ? (
                <Points
                  items={section.items.map((item) => ({ key: item.title, title: item.title, text: item.body }))}
                />
              ) : null}
            </Section>
          ))}
        </article>
        {content.faq?.length ? (
          <Section id="common-questions" title="Common questions">
            <Faq
              items={content.faq.map((item) => ({ key: item.question, question: item.question, answer: item.answer }))}
            />
          </Section>
        ) : null}
        {content.updated ? (
          <p className="ss-updated">
            Last updated:{" "}
            <time dateTime={new Date(content.updated).toISOString().slice(0, 10)}>{content.updated}</time>.
          </p>
        ) : null}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
