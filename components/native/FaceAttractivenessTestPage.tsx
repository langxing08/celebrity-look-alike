// The face-attractiveness-test page: the site's shipped celebrity-match engine
// as this page's own preset — the tool is the first screen (the page's copy
// says "the tool at the top of this page"), the approved copy follows it in
// content order. No new tool: the same component reads the same facial
// landmarks; this page presents the symmetry and proportion readings it gives.

import { Closing, Faq, HeroTool, Points, Section, inline } from "@/components/Layout";
import { SiteFooter, SiteHeader, SkipLink } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import CelebrityMatchTool from "./CelebrityMatchTool";
import { uiStringsFor } from "@/lib/ui-strings";
import raw from "@/content/face-attractiveness-test.json";

type SectionRow = {
  id: string;
  title: string;
  body?: string;
  items?: { title: string; body: string }[];
};

type FaceAttractivenessContent = {
  h1: string;
  heroText: string;
  toolTagline?: string;
  updated?: string;
  sections: SectionRow[];
  faqTitle?: string;
  faq: { question: string; answer: string }[];
  closing?: { title: string; body: string; action: string };
};

const content = raw as unknown as FaceAttractivenessContent;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

// Code-drawn tables for the page's prose run: each one shows what its section
// says, using only facts already in the tool's own labels and readouts. The
// worked-example figures are illustrative values showing the panel's layout
// for one hypothetical selfie, never a captured run.
function ReadingsTable() {
  return (
    <div className="ss-scroll">
      <table>
        <caption className="ss-small">The five readings the panel shows</caption>
        <thead>
          <tr>
            <th scope="col">Reading</th>
            <th scope="col">What the panel measures</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Mirror alignment</td>
            <td>How closely paired features line up across the centre line, as a percentage</td>
          </tr>
          <tr>
            <td>Face width ÷ height</td>
            <td>Face width divided by face height — the panel&apos;s &quot;classic proportion ratio&quot; note</td>
          </tr>
          <tr>
            <td>Eye spacing</td>
            <td>Pupil-to-pupil distance ÷ face width</td>
          </tr>
          <tr>
            <td>Nose length</td>
            <td>Bridge ÷ face height</td>
          </tr>
          <tr>
            <td>Brow tilt</td>
            <td>Degrees from level</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function WorkedExampleTable() {
  return (
    <div className="ss-scroll">
      <table>
        <caption className="ss-small">A worked reading for one hypothetical selfie — figures illustrative, not a measured run</caption>
        <thead>
          <tr>
            <th scope="col">Reading</th>
            <th scope="col">The worked example</th>
            <th scope="col">What it measures</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Mirror alignment</td>
            <td>98%</td>
            <td>Paired features across the centre line</td>
          </tr>
          <tr>
            <td>Face width ÷ height</td>
            <td>0.90</td>
            <td>The classic proportion ratio</td>
          </tr>
          <tr>
            <td>Eye spacing</td>
            <td>0.47</td>
            <td>Pupil-to-pupil ÷ face width</td>
          </tr>
          <tr>
            <td>Nose length</td>
            <td>0.32</td>
            <td>Bridge ÷ face height</td>
          </tr>
          <tr>
            <td>Brow tilt</td>
            <td>+1.2°</td>
            <td>Degrees from level</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function FaqGlanceTable() {
  return (
    <div className="ss-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">The question in brief</th>
            <th scope="col">The answer</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Do you get a score?</td>
            <td>No — geometric readings only, never an attractiveness score</td>
          </tr>
          <tr>
            <td>Take the result seriously?</td>
            <td>No — for fun only, nothing medical or cosmetic</td>
          </tr>
          <tr>
            <td>Compare with a friend?</td>
            <td>It wouldn&apos;t mean anything — each reading describes one photo</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function sectionAside(id: string) {
  if (id === "reading-your-numbers") return <ReadingsTable />;
  if (id === "worked-example") return <WorkedExampleTable />;
  return undefined;
}

export default function FaceAttractivenessTestPage() {
  const t = uiStringsFor(siteConfig.language);

  return (
    <>
      <SkipLink config={siteConfig} />
      <SiteHeader config={siteConfig} currentPath="/face-attractiveness-test/" />
      <main id="main">
        <HeroTool
          id="start"
          title={content.h1}
          intro={<p style={{ maxInlineSize: "62ch" }}>{inline(content.heroText)}</p>}
        >
          <CelebrityMatchTool
            t={t}
            siteName={siteConfig.brandName}
            siteUrl={SITE_URL}
            variant="attractiveness"
          />
          {content.toolTagline ? (
            <p className="ss-small" style={{ maxInlineSize: "52ch" }} data-tool-tagline="">
              {content.toolTagline}
            </p>
          ) : null}
        </HeroTool>

        {content.sections
          .filter((section) => section.id !== "privacy")
          .map((section) => (
            <Section key={section.id} id={section.id} title={section.title} lead={section.body} aside={sectionAside(section.id)}>
              {section.items?.length
                ? <Points items={section.items.map((item) => ({ key: item.title, title: item.title, text: item.body }))} />
                : null}
            </Section>
          ))}

        {content.faq.length ? (
          <Section id="faq" title={content.faqTitle ?? "Common questions"} aside={<FaqGlanceTable />}>
            <Faq items={content.faq} />
            {content.updated ? (
              <p className="ss-updated">
                Last updated:{" "}
                <time dateTime={new Date(content.updated).toISOString().slice(0, 10)}>{content.updated}</time>.
              </p>
            ) : null}
          </Section>
        ) : null}

        {content.sections
          .filter((section) => section.id === "privacy")
          .map((section) => (
            <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
              {section.items?.length
                ? <Points items={section.items.map((item) => ({ key: item.title, title: item.title, text: item.body }))} />
                : null}
            </Section>
          ))}

        {content.closing ? (
          <Closing
            id="try-it"
            title={content.closing.title}
            line={content.closing.body}
            action={
              <a className="ss-primary ss-primary-link" href="#start">{content.closing.action}</a>
            }
          />
        ) : null}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
