// The home page: the tool is the first screen (the approved comp), the
// page's own copy follows it in content order. How-it-works sits below the
// tool as its own section: the tool's first screen stays the decision
// (add a photo, run), not a wall of explanation beside it.

import { Closing, Faq, HeroTool, Points, Section, inline } from "@/components/Layout";
import { SiteFooter, SiteHeader, SkipLink } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import CelebrityMatchTool from "./CelebrityMatchTool";
import { uiStringsFor } from "@/lib/ui-strings";
import raw from "@/content/home.json";
import { SCORE_BANDS } from "@/lib/celebrity/score-bands";

type SectionRow = {
  id: string;
  title: string;
  body?: string;
  /** Optional short lead; the rest of the body then flows as paragraphs below. */
  lead?: string;
  items?: { title: string; body: string }[];
  steps?: { title: string; body: string }[];
};

type HomeContent = {
  h1: string;
  heroText: string;
  /** The date the page's own copy was last reviewed, shown near the page's end. */
  updated?: string;
  ctas: { label: string; href: string; primary?: boolean }[];
  sections: SectionRow[];
  faq: { question: string; answer: string }[];
};

const content = raw as unknown as HomeContent;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

// Code-drawn visuals for the page's prose run: each one shows what its
// section says, using only facts already in the approved copy — never a
// fabricated result.

function MatchPipelineFigure() {
  const steps = [
    "Your selfie",
    "Landmarks read in your browser",
    "Face descriptor — numbers only",
    "Compared with the celebrity library",
    "Ranked matches with a similarity %",
  ];
  const boxH = 34;
  const gap = 20;
  const top = 8;
  const height = top + steps.length * boxH + (steps.length - 1) * gap;
  return (
    <svg
      role="img"
      aria-label="How a match is made: your selfie is read for facial landmarks in your browser, turned into a numeric face descriptor, compared with the bundled celebrity library, and answered with ranked matches and a similarity percentage."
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

function PhotoPrivacyTable() {
  return (
    <div className="ss-scroll" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">This generator</th>
            <th scope="col">Upload-based finders</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>The match runs in your browser</td>
            <td>Your photo is uploaded to their servers</td>
          </tr>
          <tr>
            <td>No server copy of your face — it is never sent</td>
            <td>A server copy exists, deleted after recognition</td>
          </tr>
          <tr>
            <td>No account and no waiting queue</td>
            <td>Depends on the service</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function MatchMeaningTable() {
  return (
    <div className="ss-scroll" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">A top match is</th>
            <th scope="col">A top match is not</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>An entertainment result</td>
            <td>Proof you share a family line with a star</td>
          </tr>
          <tr>
            <td>A conversation starter</td>
            <td>A verdict</td>
          </tr>
          <tr>
            <td>A read against a fixed library — a different selfie can surface a different name</td>
            <td>A beauty ranking</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function SelfieGuideFigure() {
  const rules = [
    "Face the camera straight on",
    "One face, no crowd",
    "Light from the front",
    "No sunglasses or masks",
  ];
  const rowH = 34;
  const gap = 20;
  const top = 8;
  const height = top + rules.length * rowH + (rules.length - 1) * gap;
  return (
    <svg
      role="img"
      aria-label="A photo the test reads well: face the camera straight on, one face with no crowd, light from the front, and no sunglasses or masks."
      viewBox={`0 0 320 ${height}`}
      style={{ width: "100%", height: "auto", color: "inherit" }}
    >
      {rules.map((rule, i) => {
        const y = top + i * (rowH + gap);
        return (
          <g key={rule}>
            <rect x={6} y={y} width={52} height={rowH} rx={8} fill="none" stroke="currentColor" strokeWidth={1.5} />
            <ellipse cx={32} cy={y + 17} rx={11} ry={14} fill="none" stroke="currentColor" strokeWidth={1.2} />
            <line x1={24} y1={y + 13} x2={40} y2={y + 13} stroke="currentColor" strokeWidth={1.2} />
            <text x={72} y={y + 22} fontSize={14} fill="currentColor">
              {rule}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function MatchMeasureTable() {
  return (
    <div className="ss-scroll" tabIndex={0}>
      <table>
        <tbody>
          <tr>
            <th scope="row">What is read</th>
            <td>Eye spacing, nose length, jaw line</td>
          </tr>
          <tr>
            <th scope="row">What it is compared with</th>
            <td>Every portrait in the bundled celebrity library</td>
          </tr>
          <tr>
            <th scope="row">What comes back</th>
            <td>Ranked names, each carrying a similarity percentage</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** What the example run hands back, drawn from the shipped tool's own output
 * states — no fabricated scores, only what the run actually shows. */
function ExampleResultFigure() {
  const rows = [
    "5 ranked matches, a similarity % each",
    "A share card: square and story",
    "Same engine as your own selfie",
    "No upload: it runs on the page",
  ];
  const rowH = 34;
  const gap = 20;
  const top = 8;
  const height = top + rows.length * rowH + (rows.length - 1) * gap;
  return (
    <svg
      role="img"
      aria-label="What the example run gives you: five ranked matches, each with a similarity percentage; a share card in square and story sizes; the same engine your own selfie runs on; no upload, because it runs on the page."
      viewBox={`0 0 320 ${height}`}
      style={{ width: "100%", height: "auto", color: "inherit" }}
    >
      {rows.map((row, i) => {
        const y = top + i * (rowH + gap);
        return (
          <g key={row}>
            <rect x={6} y={y} width={308} height={rowH} rx={8} fill="none" stroke="currentColor" strokeWidth={1.5} />
            <circle cx={26} cy={y + 17} r={7} fill="currentColor" />
            <path d={`M22.6 ${y + 17} l2.4 2.4 4.4 -5`} stroke="var(--ss-surface, #fff)" strokeWidth={1.6} fill="none" strokeLinecap="round" />
            <text x={44} y={y + 22} fontSize={13} fill="currentColor">
              {row}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** A body with blank-line-separated paragraphs reads as paragraphs, not one blob. */
function isMultiPara(body: string | undefined): body is string {
  return !!body && body.includes("\n\n");
}

function paragraphsOf(body: string) {
  return body
    .split(/\n{2,}/)
    .filter(Boolean)
    .map((para, index) => (
      <p key={index}>{inline(para)}</p>
    ));
}

function sectionAside(id: string) {
  if (id === "how-it-works") return <MatchPipelineFigure />;
  if (id === "privacy") return <PhotoPrivacyTable />;
  if (id === "photo-tips") return <SelfieGuideFigure />;
  if (id === "example-result") return <ExampleResultFigure />;
  if (id === "who-do-i-look-like") return <MatchMeasureTable />;
  // "what-a-match-does-not-mean" has no aside: its MatchMeaningTable renders
  // full-width below the prose, so the table is not squeezed into a narrow
  // right-hand column (owner, 2026-12: the table sat too far right).
  return undefined;
}

export default function HomePage() {
  const t = uiStringsFor("en");
  const how = content.sections.find((s) => s.id === "how-it-works");
  const body = content.sections.filter((s) => s.id !== "how-it-works" && s.id !== "faq" && s.id !== "closing");
  const faqSection = content.sections.find((s) => s.id === "faq");
  const closing = content.sections.find((s) => s.id === "closing");
  const primaryCta = content.ctas.find((c) => c.primary) ?? content.ctas[0];
  const quietCta = content.ctas.find((c) => !c.primary);

  return (
    <>
      <SkipLink config={siteConfig} />
      <SiteHeader config={siteConfig} currentPath="/" />
      <main id="main">
        <HeroTool
          id="start"
          title={content.h1}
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
          <CelebrityMatchTool
            t={t}
            siteName="Celebrity Look Alike"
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

        {how ? (
          <Section id={how.id} title={how.title} lead={how.body} aside={sectionAside(how.id)}>
            <ol className="ss-steps">
              {how.steps?.map((s) => (
                <li key={s.title}>
                  <span className="ss-step-title">{s.title}</span>
                  <p className="ss-step-body">{s.body}</p>
                </li>
              ))}
            </ol>
          </Section>
        ) : null}

        {body.map((section) =>
          section.id === "what-the-score-means" ? (
            <Section key={section.id} id={section.id} title={section.title} lead={section.lead ?? section.body} band>
              {section.lead ? section.body : undefined}
              <div className="ss-ledger">
                {SCORE_BANDS.map((bandRow) => (
                  <div className="ss-ledger-row" key={bandRow.range}>
                    <span className="ss-ledger-range">{bandRow.range}</span>
                    <span className="ss-ledger-label">{bandRow.label}</span>
                    <span className="ss-ledger-note">{bandRow.note}</span>
                  </div>
                ))}
              </div>
            </Section>
          ) : (
            <Section
              key={section.id}
              id={section.id}
              title={section.title}
              lead={isMultiPara(section.body) ? undefined : section.lead ?? section.body}
              aside={sectionAside(section.id)}
            >
              {isMultiPara(section.body)
                ? paragraphsOf(section.body)
                : section.lead
                  ? section.body
                  : undefined}
              {section.items?.length
                ? <Points items={section.items.map((item) => ({ key: item.title, title: item.title, text: item.body }))} />
                : null}
              {section.id === "what-a-match-does-not-mean" ? <MatchMeaningTable /> : null}
            </Section>
          ),
        )}

        {faqSection ? (
          <Section id="faq" title={faqSection.title} lead={faqSection.body}>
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
              <a className="ss-primary ss-primary-link" href="#start">{primaryCta.label}</a>
            }
          />
        ) : null}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
