// /celebrity-look-alike-actors/ — the actor variant of the site's
// celebrity-match stage card: the same shipped engine, preset to the actors
// library (the ranked list draws only from actors), tool first, approved
// copy after.

import { Closing, Faq, HeroTool, inline, Points, Section } from "@/components/Layout";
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
  paras?: string[];
  table?: { caption?: string; headers: string[]; rows: string[][] };
  figure?: { src: string; alt: string; caption: string; credit?: string };
};

function LibraryVsFullTable() {
  // The frozen page tree declares this comparison block as "library-difference";
  // the table is that block's rendered anchor, inside the actor-library section.
  return (
    <div id="library-difference" className="ss-scroll" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">What</th>
            <th scope="col">The actor match</th>
            <th scope="col">The full match</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Matching engine</th>
            <td>The same one</td>
            <td>The same one</td>
          </tr>
          <tr>
            <th scope="row">Faces compared</th>
            <td>Actors only</td>
            <td>The whole bundled library</td>
          </tr>
          <tr>
            <th scope="row">Ranked list</th>
            <td>Filtered to actors</td>
            <td>Unfiltered</td>
          </tr>
          <tr>
            <th scope="row">A given actor&rsquo;s percentage</th>
            <td>Same in both</td>
            <td>Same in both</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

type ActorsContent = {
  h1: string;
  heroText: string;
  /** One line naming the shipped tool, shown under the H1 beside it. */
  toolBlurb?: string;
  /** The date the page's own copy was last reviewed, shown near the page's end. */
  updated?: string;
  ctas?: { label: string; href: string; primary?: boolean }[];
  sections: SectionRow[];
  faq: { question: string; answer: string }[];
};

/** A section's own data table (ranked sample output and the like). */
function SectionDataTable({ table }: { table: NonNullable<SectionRow["table"]> }) {
  return (
    <table className="data-table">
      {table.caption ? <caption className="ss-small">{inline(table.caption)}</caption> : null}
      <thead>
        <tr>
          {table.headers.map((header) => (
            <th key={header} scope="col">{header}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((row, rowIndex) => (
          <tr key={row[0] ?? rowIndex}>
            {row.map((cell, cellIndex) =>
              cellIndex === 0 ? <th key={cellIndex} scope="row">{cell}</th> : <td key={cellIndex}>{cell}</td>,
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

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
          lead={content.toolBlurb}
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
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            lead={section.body}
            aside={
              section.figure || section.table ? (
                <>
                  {section.figure ? (
                    <figure>
                      <img src={section.figure.src} alt={section.figure.alt} loading="lazy" width={960} height={1200} />
                      <figcaption>
                        {inline(section.figure.caption)}
                        {section.figure.credit ? (
                          <>
                            {" "}
                            <span className="ss-small">{inline(section.figure.credit)}</span>
                          </>
                        ) : null}
                      </figcaption>
                    </figure>
                  ) : null}
                  {/* The sample input and its actual ranked output belong
                      together: a section with both shows the table under the
                      figure in the aside, not as a lone block in the flow that
                      leaves the figure's column empty below it. */}
                  {section.figure && section.table ? (
                    <div className="ss-scroll" tabIndex={0}>
                      <SectionDataTable table={section.table} />
                    </div>
                  ) : null}
                </>
              ) : undefined
            }
          >
            {section.items?.length ? (
              <Points
                items={section.items.map((item) => ({ key: item.title, title: item.title, text: item.body }))}
              />
            ) : null}
            {section.id === "actor-library" ? <LibraryVsFullTable /> : null}
            {section.table && !section.figure ? <SectionDataTable table={section.table} /> : null}
            {section.paras?.map((para, index) => (
              <p key={index}>{inline(para)}</p>
            ))}
          </Section>
        ))}

        {content.faq.length ? (
          <Section id="faq" title={faqSection?.title ?? "Common questions"} lead={faqSection?.body}>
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
