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

function ScoreReadsTable() {
  return (
    <div className="ss-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">The similarity % reads</th>
            <th scope="col">It barely registers</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Distances and angles between facial landmarks</td>
            <td>Hair</td>
          </tr>
          <tr>
            <td>Face structure — how your bone layout sits beside a twin&apos;s</td>
            <td>Makeup</td>
          </tr>
          <tr>
            <td>Geometry only, computed on your own device</td>
            <td>Expression</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function PhotoPrivacyTable() {
  return (
    <div className="ss-scroll">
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
    <div className="ss-scroll">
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
            <td>Where does your photo go?</td>
            <td>Nowhere — the match runs in your browser, on your own device</td>
          </tr>
          <tr>
            <td>Do you need an account?</td>
            <td>No account, no sign-up — drop a photo and run</td>
          </tr>
          <tr>
            <td>What does the similarity % mean?</td>
            <td>An entertainment read — a conversation starter, not a verdict or a scientific measure</td>
          </tr>
          <tr>
            <td>What do you get?</td>
            <td>Ranked celebrity matches, each with a similarity percentage</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function sectionAside(id: string) {
  if (id === "who-do-i-look-like") return <MatchPipelineFigure />;
  if (id === "reading-your-score") return <ScoreReadsTable />;
  if (id === "your-photo-stays-yours") return <PhotoPrivacyTable />;
  if (id === "what-a-match-does-not-mean") return <MatchMeaningTable />;
  return undefined;
}

export default function HomePage() {
  const t = uiStringsFor("en");
  const how = content.sections.find((s) => s.id === "how-it-works");
  const body = content.sections.filter((s) => s.id !== "how-it-works" && s.id !== "faq" && s.id !== "start");
  const faqSection = content.sections.find((s) => s.id === "faq");
  const closing = content.sections.find((s) => s.id === "start");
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
          <CelebrityMatchTool t={t} siteName="Celebrity Look Alike" siteUrl={SITE_URL} />
        </HeroTool>

        {how ? (
          <Section id={how.id} title={how.title} lead={how.body}>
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

        {body.map((section) => (
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            lead={section.lead ?? section.body}
            aside={sectionAside(section.id)}
          >
            {section.lead ? section.body : undefined}
            {section.items?.length
              ? <Points items={section.items.map((item) => ({ key: item.title, title: item.title, text: item.body }))} />
              : null}
          </Section>
        ))}

        {faqSection ? (
          <Section id="faq" title={faqSection.title} lead={faqSection.body} aside={<FaqGlanceTable />}>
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
