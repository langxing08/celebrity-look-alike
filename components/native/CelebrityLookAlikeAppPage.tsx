// The celebrity-look-alike-app page: the comparison page for visitors deciding
// between an installed celebrity look alike app and this site's browser tool.
// Same family as the generator page — same header, footer, tool, kit — with the
// approved copy rendered as written, including the comparison table it carries
// inline as a markdown table.

import type { ReactNode } from "react";

import { Closing, Faq, HeroTool, inline, Points, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader, SkipLink } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import CelebrityMatchTool from "./CelebrityMatchTool";
import { uiStringsFor } from "@/lib/ui-strings";
import raw from "@/content/celebrity-look-alike-app.json";

type AppSection = {
  id: string;
  title: string;
  body: string;
  items?: { title: string; body: string }[];
};

type AppContent = {
  h1: string;
  heroText: string;
  ctas: { label: string; href: string; primary?: boolean }[];
  sections: AppSection[];
  faq: { question: string; answer: string }[];
};

const content = raw as unknown as AppContent;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

/** The cells of one markdown table row (leading and trailing pipe dropped). */
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());

const isTable = (block: string) => block.trim().startsWith("|");

/** The comparison table the copy carries inline: parsed, never rewritten.
 *  min-inline-size: max-content keeps the six prose columns at their natural
 *  width so the frame scrolls on a phone instead of squeezing the cells. */
function ComparisonTable({ block }: { block: string }) {
  const lines = block
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const columns = cells(lines[0]);
  const rows = lines.slice(2).map(cells);
  return (
    <table style={{ minInlineSize: "max-content" }}>
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column} scope="col">
              {inline(column)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row[0]}>
            {row.map((cell, cellIndex) => (
              <td key={cellIndex}>{inline(cell)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Prose blocks and any inline table, in the copy's order. A plain function, not a
 *  component: its array must land as direct children of <Section> so the kit's
 *  framed() paragraphs each string and runs inline() over it (links, emphasis). */
function sectionBlocks(body: string): ReactNode[] {
  return body
    .split(/\n{2,}/)
    .map((block, index) => (isTable(block) ? <ComparisonTable key={index} block={block} /> : block));
}

export default function CelebrityLookAlikeAppPage() {
  const t = uiStringsFor(siteConfig.language);
  const primaryCta = content.ctas.find((cta) => cta.primary) ?? content.ctas[0];

  return (
    <>
      <SkipLink config={siteConfig} />
      <SiteHeader config={siteConfig} currentPath="/celebrity-look-alike-app/" />
      <main id="main">
        <HeroTool id="start" title={content.h1} intro={content.heroText}>
          <CelebrityMatchTool
            t={t}
            siteName={siteConfig.brandName}
            siteUrl={SITE_URL}
            example={{
              label: "Try an example",
              image: "/examples/example-face.jpg",
              note: "This run used the example photo — add your own selfie for your own matches.",
              credit: {
                name: "Andrea Piacquadio",
                photoUrl: "https://www.pexels.com/photo/woman-in-collared-shirt-774909/",
                licenseName: "Pexels License (free for commercial use)",
                licenseUrl: "https://www.pexels.com/license/",
              },
            }}
          />
        </HeroTool>

        {content.sections.map((section) => (
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            lead={section.items?.length ? section.body : undefined}
          >
            {section.items?.length
              ? (
                <Points
                  items={section.items.map((item) => ({ key: item.title, title: item.title, text: item.body }))}
                />
              )
              : sectionBlocks(section.body)}
          </Section>
        ))}

        {content.faq.length ? (
          <Section id="faq" title="Common questions">
            <Faq items={content.faq} />
          </Section>
        ) : null}

        <Closing
          id="skip-the-install"
          title="Skip the install"
          action={
            <a className="ss-primary ss-primary-link" href={primaryCta.href}>
              {primaryCta.label}
            </a>
          }
        />
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
