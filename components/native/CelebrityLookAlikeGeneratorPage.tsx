// The celebrity-look-alike-generator page: the same shipped celebrity-match
// engine as the homepage and the other tool-variant pages, presented under the
// generator keyword — tool first, approved copy after.

import { Closing, Faq, HeroTool, Points, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader, SkipLink } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import CelebrityMatchTool from "./CelebrityMatchTool";
import { uiStringsFor } from "@/lib/ui-strings";
import raw from "@/content/celebrity-look-alike-generator.json";

type TableSpec = {
  caption?: string;
  columns: string[];
  rows: string[][];
};

type SectionRow = {
  id: string;
  title: string;
  body?: string;
  items?: { title: string; body: string }[];
  table?: TableSpec;
};

type GeneratorContent = {
  h1: string;
  heroText: string;
  /** The date the page's own copy was last reviewed, shown near the page's end. */
  updated?: string;
  sections: SectionRow[];
  faq: { question: string; answer: string }[];
};

const content = raw as unknown as GeneratorContent;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

export default function CelebrityLookAlikeGeneratorPage() {
  const t = uiStringsFor(siteConfig.language);

  // "your-turn" is not a reading section: it closes the page after the FAQ
  // with the tool's own verb and a link back to the tool at #start.
  const closing = content.sections.find((section) => section.id === "your-turn");
  const sections = content.sections.filter((section) => section.id !== "your-turn");

  return (
    <>
      <SkipLink config={siteConfig} />
      <SiteHeader config={siteConfig} currentPath="/celebrity-look-alike-generator/" />
      <main id="main">
        <HeroTool id="start" title={content.h1} intro={content.heroText}>
          <CelebrityMatchTool t={t} siteName={siteConfig.brandName} siteUrl={SITE_URL} />
        </HeroTool>

        {sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
            {section.table
              ? (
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
                        <tr key={row[0]}>
                          {row.map((cell, cellIndex) => (
                            <td key={cellIndex}>{cell}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
              : null}
            {section.items?.length
              ? (
                <Points
                  items={section.items.map((item) => ({ key: item.title, title: item.title, text: item.body }))}
                />
              )
              : null}
          </Section>
        ))}

        {content.faq.length ? (
          <Section id="faq" title="Common questions">
            <Faq items={content.faq} />
            {content.updated ? (
              <p className="ss-updated">
                Last updated:{" "}
                <time dateTime={new Date(content.updated).toISOString().slice(0, 10)}>{content.updated}</time>.
              </p>
            ) : null}
          </Section>
        ) : null}

        {closing ? (
          <Closing
            id={closing.id}
            title={closing.title}
            line={closing.body}
            action={
              <a className="ss-primary ss-primary-link" href="#start">{t.primaryReady}</a>
            }
          />
        ) : null}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
