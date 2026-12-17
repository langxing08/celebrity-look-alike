// The who-do-i-look-like page: the same shipped celebrity-match engine as the
// homepage and /what-celebrity-do-i-look-like/, preset for the broader
// "who do I look like" question — tool first, approved copy after.

import { Closing, Faq, HeroTool, inline, Points, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader, SkipLink } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import CelebrityMatchTool from "./CelebrityMatchTool";
import { uiStringsFor } from "@/lib/ui-strings";
import raw from "@/content/who-do-i-look-like.json";

type SectionRow = {
  id: string;
  title: string;
  body?: string;
  items?: { title: string; body: string }[];
  paras?: string[];
  /** A support table under the section's prose; the kit wraps it in a scrolling frame. */
  table?: { caption?: string; headers: string[]; rows: string[][] };
};

type WhoDoILookLikeContent = {
  h1: string;
  heroText: string;
  /** The date the page's own copy was last reviewed, shown near the page's end. */
  updated?: string;
  sections: SectionRow[];
  faq: { question: string; answer: string }[];
};

const content = raw as unknown as WhoDoILookLikeContent;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

export default function WhoDoILookLikePage() {
  const t = uiStringsFor(siteConfig.language);

  // "your-turn" is not a reading section: it closes the page after the FAQ
  // with the tool's own verb and a link back to the tool at #start.
  const closing = content.sections.find((section) => section.id === "your-turn");
  const sections = content.sections.filter((section) => section.id !== "your-turn");

  return (
    <>
      <SkipLink config={siteConfig} />
      <SiteHeader config={siteConfig} currentPath="/who-do-i-look-like/" />
      <main id="main">
        <HeroTool id="how-to-start" title={content.h1} intro={content.heroText}>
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
              <p key={index} id={section.id === "the-ranked-answer" && index === 0 ? "your-photo-stays-yours" : undefined}>
                {inline(para)}
              </p>
            ))}
            {section.table ? (
              <table>
                {section.table.caption ? <caption>{section.table.caption}</caption> : null}
                <thead>
                  <tr>
                    {section.table.headers.map((header) => (
                      <th key={header} scope="col">{header}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {section.table.rows.map((row) => (
                    <tr key={row[0]}>
                      {row.map((cell, index) => (
                        <td key={index}>{inline(cell)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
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
              <a className="ss-primary ss-primary-link" href="#how-to-start">{t.choose}</a>
            }
          />
        ) : null}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
