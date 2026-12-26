// The methodology guide: how the celebrity look alike engine works, step by
// step. A guide page, not a tool page: the approved composition carries the
// staged pipeline (numbered steps, then the stage table), why two sites
// disagree, where matches go wrong, and the common questions — with the
// approved call to action into the tool on the home page at the top and the
// same action again once the reader is done. The whole tool is never
// embedded here.
import { Faq, Points, Section, inline } from "@/components/Layout";
import { SiteFooter, SiteHeader, SkipLink } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import raw from "@/content/how-does-celebrity-look-alike-work.json";

type GuideStep = { title: string; body: string };
type GuideTable = {
  caption?: string;
  columns: string[];
  rows: { cells: string[] }[];
};
type GuideSection = {
  id: string;
  title: string;
  body?: string;
  steps?: GuideStep[];
  items?: { title: string; body: string }[];
  table?: GuideTable;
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

export default function HowItWorksPage() {
  return (
    <>
      <SkipLink config={siteConfig} />
      <SiteHeader config={siteConfig} currentPath="/how-does-celebrity-look-alike-work/" />
      <main id="main">
        <Section id="how-it-works-top" className="page-head">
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
              {section.steps?.length ? (
                <ol className="ss-steps">
                  {section.steps.map((step) => (
                    <li key={step.title}>
                      <h3>{step.title}</h3>
                      <p>{inline(step.body)}</p>
                    </li>
                  ))}
                </ol>
              ) : null}
              {section.table ? (
                <div className="ss-scroll" tabIndex={0}>
                  <table>
                    {section.table.caption ? <caption>{section.table.caption}</caption> : null}
                    <thead>
                      <tr>
                        {section.table.columns.map((column) => (
                          <th key={column} scope="col">{column}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {section.table.rows.map((row) => (
                        <tr key={row.cells[0]}>
                          {row.cells.map((cell, index) => (
                            <td key={index}>{cell}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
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
