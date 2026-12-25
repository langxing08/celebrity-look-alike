// The face-similarity-test page: the site's shipped celebrity-match engine
// as this page's own preset — the tool is the first screen (the page's copy
// says "use the tool above"), the approved copy follows it in content order.

import { Faq, HeroTool, inline, Points, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader, SkipLink } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import CelebrityMatchTool from "./CelebrityMatchTool";
import { uiStringsFor } from "@/lib/ui-strings";
import raw from "@/content/face-similarity-test.json";

type SectionRow = {
  id: string;
  title: string;
  body?: string;
  items?: { title: string; body: string }[];
  paras?: string[];
};

type FaceSimilarityContent = {
  h1: string;
  heroText: string;
  sections: SectionRow[];
  faq: { question: string; answer: string }[];
  updated?: string;
};

const content = raw as unknown as FaceSimilarityContent;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

// Code-drawn visuals for the page's prose run: each one shows what its section
// says, using only facts already in the approved copy — never a fabricated result.

function TestFlowFigure() {
  const steps = [
    "Drop in one photo",
    "Face detection finds your face",
    "Feature detection reads shape and spacing",
    "Compared with each reference face",
    "A similarity percentage per match",
  ];
  const boxH = 34;
  const gap = 20;
  const top = 8;
  const height = top + steps.length * boxH + (steps.length - 1) * gap;
  return (
    <svg
      role="img"
      aria-label="The face similarity test in five steps: drop in one photo; face detection finds your face; feature detection reads the shape and spacing of your features; the readings are compared with each celebrity reference face; you get a similarity percentage per match."
      viewBox={`0 0 320 ${height}`}
      style={{ width: "100%", height: "auto", color: "inherit" }}
    >
      {steps.map((step, i) => {
        const y = top + i * (boxH + gap);
        return (
          <g key={step}>
            <rect x={6} y={y} width={308} height={boxH} rx={8} fill="none" stroke="currentColor" strokeWidth={1.5} />
            <text x={160} y={y + 22} textAnchor="middle" fontSize={14} fill="currentColor">
              {step}
            </text>
            {i < steps.length - 1 ? (
              <g fill="currentColor" stroke="none">
                <rect x={159} y={y + boxH} width={2} height={gap - 8} />
                <polygon points={`154,${y + boxH + gap - 6} 166,${y + boxH + gap - 6} 160,${y + boxH + gap}`} />
              </g>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

function EngineStepsTable() {
  return (
    <div className="ss-scroll" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">Engine step</th>
            <th scope="col">What it does</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Face detection</td>
            <td>Finds the face in your photo</td>
          </tr>
          <tr>
            <td>Feature detection</td>
            <td>Reads the shape and spacing of your features</td>
          </tr>
          <tr>
            <td>Comparison</td>
            <td>Turns the closeness to each celebrity reference face into one reading</td>
          </tr>
          <tr>
            <td>The similarity percentage</td>
            <td>How near your features sit to theirs</td>
          </tr>
          <tr>
            <td>Where it runs</td>
            <td>On your own device, inside your browser tab</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function PhotoPrivacyTable() {
  return (
    <div className="ss-scroll" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">This test</th>
            <th scope="col">Upload-based finders</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Processed in memory, on your own device</td>
            <td>Your photo is uploaded to their servers</td>
          </tr>
          <tr>
            <td>Never sent to any server</td>
            <td>A server copy exists while it is processed</td>
          </tr>
          <tr>
            <td>Nothing is stored once you close the tab</td>
            <td>Deletion depends on the service</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function ResultReadsTable() {
  return (
    <div className="ss-scroll" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">Your result contains</th>
            <th scope="col">What it is</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>A list of top celebrity matches</td>
            <td>Ranked, closest first</td>
          </tr>
          <tr>
            <td>A similarity percentage on every match</td>
            <td>The tool&apos;s own output, nothing added</td>
          </tr>
          <tr>
            <td>A shareable result card</td>
            <td>Rendered for every match — save it or share it to your feed</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function FaqGlanceTable() {
  return (
    <div className="ss-scroll" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">The question in brief</th>
            <th scope="col">The answer</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>What is a face similarity test?</td>
            <td>Your features compared against celebrity reference faces, answered with a similarity percentage per one</td>
          </tr>
          <tr>
            <td>Is the percentage scientific?</td>
            <td>No — a fun estimate for entertainment, a conversation starter, not a verdict</td>
          </tr>
          <tr>
            <td>What happens to your photo?</td>
            <td>Nothing leaves your device</td>
          </tr>
          <tr>
            <td>Does the test run locally — is anything uploaded?</td>
            <td>It runs locally: nothing is uploaded, stored or sent to any server</td>
          </tr>
          <tr>
            <td>Will a different photo change my result?</td>
            <td>It can — lighting, angle and expression reshape the reading; use your best straight-on, evenly lit shot</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function LowScoreFactsTable() {
  return (
    <div className="ss-scroll" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">What a low score usually describes</th>
            <th scope="col">What to do with it</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>The photo, not your face</td>
            <td>Retake it before you doubt the result</td>
          </tr>
          <tr>
            <td>Shot problems deflating the reading</td>
            <td>Frontal, unfiltered, evenly lit — then run it again</td>
          </tr>
          <tr>
            <td>Two runs naming different leaders</td>
            <td>Both results are real; quote one run with its percentage</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function EngineDoorsTable() {
  return (
    <div className="ss-scroll" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">The question</th>
            <th scope="col">Where the same engine answers it</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Which celebrities do I look like overall?</td>
            <td>
              <a href="/">Celebrity look alike generator</a>
            </td>
          </tr>
          <tr>
            <td>The full ranked field, plainly phrased</td>
            <td>
              <a href="/who-do-i-look-like/">Who do I look like</a>
            </td>
          </tr>
          <tr>
            <td>A single reading instead of a ranking</td>
            <td>
              <a href="/face-attractiveness-test/">Face attractiveness test</a>
            </td>
          </tr>
          <tr>
            <td>One photo in, every reference face scored</td>
            <td>This page — the face similarity test</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function sectionAside(id: string) {
  if (id === "the-test") return <TestFlowFigure />;
  if (id === "what-it-measures") return <EngineStepsTable />;
  if (id === "privacy") return <PhotoPrivacyTable />;
  if (id === "your-result") return <ResultReadsTable />;
  if (id === "low-score") return <LowScoreFactsTable />;
  return undefined;
}

export default function FaceSimilarityTestPage() {
  const t = uiStringsFor(siteConfig.language);

  // "try-it" is not a reading section: it closes the page after the FAQ with
  // the tool's own verb and a link back to the tool at #start.
  const tryIt = content.sections.find((section) => section.id === "try-it");
  const sections = content.sections.filter((section) => section.id !== "try-it");

  return (
    <>
      <SkipLink config={siteConfig} />
      <SiteHeader config={siteConfig} currentPath="/face-similarity-test/" />
      <main id="main">
        <HeroTool id="start" title={content.h1} intro={content.heroText}>
          <CelebrityMatchTool t={t} siteName={siteConfig.brandName} siteUrl={SITE_URL} />
        </HeroTool>

        {sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title} lead={section.body} aside={sectionAside(section.id)}>
            {section.items?.length
              ? <Points items={section.items.map((item) => ({ key: item.title, title: item.title, text: item.body }))} />
              : null}
            {section.paras?.map((para, index) => (
              <p key={index}>{inline(para)}</p>
            ))}
            {/* same-engine: the doors table belongs in the reading flow —
                beside it the short body left half a column empty. */}
            {section.id === "same-engine" ? <EngineDoorsTable /> : null}
          </Section>
        ))}

        {content.faq.length ? (
          <Section id="faq" title="Common questions" aside={<FaqGlanceTable />}>
            <Faq items={content.faq} />
            {content.updated ? (
              <p className="ss-updated">
                Last updated:{" "}
                <time dateTime={new Date(content.updated).toISOString().slice(0, 10)}>{content.updated}</time>.
              </p>
            ) : null}
          </Section>
        ) : null}

        {tryIt ? (
          <Section id="try-it" title={tryIt.title} lead={tryIt.body} band className="ss-closing">
            {tryIt.paras?.map((para, index) => (
              <p key={index}>{inline(para)}</p>
            ))}
            {tryIt.items?.length
              ? <Points items={tryIt.items.map((item) => ({ key: item.title, title: item.title, text: item.body }))} />
              : null}
            <div className="ss-closing-action">
              <a className="ss-primary ss-primary-link" href="#start">{t.primaryReady}</a>
            </div>
          </Section>
        ) : null}

      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
