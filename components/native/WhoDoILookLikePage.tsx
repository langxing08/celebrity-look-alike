// Companion notes for the four prose sections. They render as the section's
// own short lead-in, above its Points and closing paragraphs: as a sidebar
// they sat beside prose capped at 80ch inside a wider track, leaving a
// ~350px empty column between the two at 1440px (a long track can only fill
// with content that spans it, and prose never does). The note stays the
// section's own facts, restated only from its copy, in the order a visitor
// meets them.
function asideNote(caption: string, rows: [string, string][]) {
  // An array, not a fragment: the layout kit flattens children, so these two
  // paragraphs count as the section's own reading prose and the prose-only
  // sections keep their centered 80ch column instead of a dead right margin.
  return [
    <p key="caption" className="ss-small">{caption}</p>,
    <p key="facts">
      {rows.map(([key, value], index) => (
        <span key={key}>
          {index > 0 ? ". " : ""}
          <strong>{key}</strong> — {value}
        </span>
      ))}
      .
    </p>,
  ];
}

function sectionAside(id: string) {
  if (id === "scores-here") {
    return asideNote("One photo's path through the ranking", [
      ["Find the face", "detection locates the face in your photo"],
      ["Build the signature", "its measurements become a string of numbers, not a picture"],
      ["Score the field", "the signature is scored against the reference library of celebrity faces"],
      ["Rank the list", "the closest names come back in order, each with its percentage"],
    ]);
  }
  if (id === "free-no-signup-steps") {
    return asideNote("The input, in brief", [
      ["Photo", "one clear, front-facing shot"],
      ["Light", "good light, no sunglasses"],
      ["Wait", "the ranked field usually comes back in a few seconds"],
      ["Next", "photo tips below; every step in order in the how-to guide"],
    ]);
  }
  if (id === "what-changes-it") {
    return asideNote("What each condition moves", [
      ["Lighting", "changes how strongly your features read"],
      ["Angle", "hides some measurements and exaggerates others"],
      ["Expression", "moves the very landmarks being measured"],
    ]);
  }
  if (id === "choosing-between-top-matches") {
    return asideNote("What this tool is not", [
      ["An identifier", "it has no idea who you are"],
      ["Beyond resemblance", "it reads nothing else from your face"],
      ["Wider than its library", "the ranking is only as wide as the celebrity reference library"],
    ]);
  }
  return undefined;
}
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
};

type WhoDoILookLikeContent = {
  h1: string;
  heroText: string;
  /** One line naming the shipped tool, shown under the H1 beside it. */
  toolBlurb?: string;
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
        <HeroTool id="how-to-start" title={content.h1} lead={content.toolBlurb} intro={content.heroText}>
          <CelebrityMatchTool t={t} siteName={siteConfig.brandName} siteUrl={SITE_URL} />
        </HeroTool>

        {sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
            {sectionAside(section.id)}
            {section.items?.length
              ? (
                <Points
                  items={section.items.map((item) => ({ key: item.title, title: item.title, text: item.body }))}
                />
              )
              : null}
            {section.paras?.map((para, index) => (
              <p key={index} id={section.id === "photo-upload" && index === 0 ? "your-photo-stays-yours" : undefined}>
                {inline(para)}
              </p>
            ))}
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
              <a className="ss-primary ss-primary-link" href="#how-to-start">{t.primaryReady}</a>
            }
          />
        ) : null}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
