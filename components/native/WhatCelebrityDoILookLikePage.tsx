// The what-celebrity-do-i-look-like page: the same shipped celebrity-match
// engine as the homepage and /face-similarity-test/, preset for the
// "what celebrity do I look like" question — tool first, approved copy after.

import { Closing, Faq, HeroTool, inline, Points, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader, SkipLink } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import CelebrityMatchTool from "./CelebrityMatchTool";
import { uiStringsFor } from "@/lib/ui-strings";
import raw from "@/content/what-celebrity-do-i-look-like.json";

type SectionRow = {
  id: string;
  title: string;
  body?: string;
  items?: { title: string; body: string }[];
  paras?: string[];
  table?: { caption?: string; headers: string[]; rows: string[][] };
  figure?: { src: string; alt: string; caption: string; credit?: string };
};

type WhatCelebrityContent = {
  h1: string;
  heroText: string;
  /** The date the page's own copy was last reviewed, shown near the page's end. */
  updated?: string;
  sections: SectionRow[];
  faq: { question: string; answer: string }[];
};

const content = raw as unknown as WhatCelebrityContent;

// Code-drawn landings for the page's long prose run: each one shows what its
// section says, using only facts already in the approved copy — never a
// fabricated result.

// One drawing, two uses: the page's figures are the same step ladder with
// different approved steps, so the drawing lives here once.
function StepsFigure({ steps, ariaLabel }: { steps: string[]; ariaLabel: string }) {
  const boxH = 34;
  const gap = 20;
  const top = 8;
  const height = top + steps.length * boxH + (steps.length - 1) * gap;
  return (
    <svg
      role="img"
      aria-label={ariaLabel}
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

function MatchRunFigure() {
  return (
    <StepsFigure
      ariaLabel="How the match runs: one selfie is turned into a numeric face signature on your device, that signature is scored against the bundled celebrity library, and the page answers with ranked matches and a similarity percentage."
      steps={[
        "One selfie in",
        "Face signature — numbers, not a picture",
        "Scored against the celebrity library, on your device",
        "Ranked matches, each with a similarity %",
      ]}
    />
  );
}

function TwoSelfiesFigure() {
  return (
    <StepsFigure
      ariaLabel="Why a new selfie can name a new celebrity: each photo gets its own numeric signature from its lighting, angle and expression, so a different photo can fairly reshuffle the ranking."
      steps={[
        "Photo 1: one selfie, as taken",
        "Signature 1: numbers from that photo",
        "Photo 2: different angle or light",
        "Signature 2: new numbers, fair new ranking",
      ]}
    />
  );
}

function TestIndexTable() {
  return (
    <div className="ss-scroll" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">The test</th>
            <th scope="col">What a pass proves</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Test 1: run the match with your internet off</td>
            <td>The photo never leaves your device</td>
          </tr>
          <tr>
            <td>Test 2: watch the network panel during a run</td>
            <td>Nothing is sent while the match runs</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function ResultPartsTable() {
  return (
    <div className="ss-scroll" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">Part of your result</th>
            <th scope="col">What it is</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>The percentage</td>
            <td>How close your photo&apos;s face signature came to that celebrity&apos;s</td>
          </tr>
          <tr>
            <td>The runners-up</td>
            <td>One clear double, or a close field of stars sharing your look</td>
          </tr>
          <tr>
            <td>The result card</td>
            <td>Your photo beside your top match, ready to download or share</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function MatchLimitsTable() {
  return (
    <div className="ss-scroll" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">A celebrity match is</th>
            <th scope="col">It is not</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>An entertainment result — a great answer for your feed</td>
            <td>A facial analysis</td>
          </tr>
          <tr>
            <td>Your face scored against the site&apos;s reference library of celebrity faces</td>
            <td>A way of finding out who you are</td>
          </tr>
          <tr>
            <td>Free, no sign-up, run in your own browser</td>
            <td>Connected to any celebrity — none is affiliated with or endorses this site</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function sectionAside(id: string) {
  if (id === "what-your-result-looks-like") return <ResultPartsTable />;
  if (id === "the-honest-answer") return <MatchLimitsTable />;
  if (id === "answer-varies") return <TwoSelfiesFigure />;
  if (id === "check-the-answer") return <TestIndexTable />;
  if (id === "how-the-match-is-made") return <MatchRunFigure />;
  return undefined;
}

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

export default function WhatCelebrityDoILookLikePage() {
  const t = uiStringsFor(siteConfig.language);

  // "your-turn" is not a reading section: it closes the page after the FAQ
  // with the tool's own verb and a link back to the tool at #start.
  const closing = content.sections.find((section) => section.id === "your-turn");
  const sections = content.sections.filter((section) => section.id !== "your-turn");

  return (
    <>
      <SkipLink config={siteConfig} />
      <SiteHeader config={siteConfig} currentPath="/what-celebrity-do-i-look-like/" />
      <main id="main">
        <HeroTool id="find-your-match" title={content.h1} intro={content.heroText}>
          <CelebrityMatchTool t={t} siteName={siteConfig.brandName} siteUrl={SITE_URL} />
        </HeroTool>

        {sections.map((section) => (
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            lead={section.body}
            aside={
              section.figure
                ? (
                  <figure>
                    <img src={section.figure.src} alt={section.figure.alt} loading="lazy" width={960} height={1200} />
                    <figcaption>
                      {inline(section.figure.caption)}
                      {section.figure.credit
                        ? (
                          <>
                            {" "}
                            <span className="ss-small">{inline(section.figure.credit)}</span>
                          </>
                        )
                        : null}
                    </figcaption>
                  </figure>
                )
                : sectionAside(section.id)}
          >
            {/* how-the-match-is-made: the figure is the section's aside, so
                the prose and the four-step ladder share the row (Section's
                data-aside flex: prose keeps 55%+, the aside takes the rest) —
                read inline, the reading column left the right half empty at
                1440px. */}
            {section.items?.length
              ? (
                <Points
                  items={section.items.map((item) => ({ key: item.title, title: item.title, text: item.body }))}
                />
              )
              : null}
            {section.table
              ? (
                <div className="ss-scroll" tabIndex={0}>
                  <table>
                    {section.table.caption ? <caption className="ss-small">{inline(section.table.caption)}</caption> : null}
                    <thead>
                      <tr>
                        {section.table.headers.map((header) => (
                          <th key={header} scope="col">{header}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {section.table.rows.map((row, rowIndex) => (
                        <tr key={row[0] ?? rowIndex}>
                          {row.map((cell, cellIndex) =>
                            cellIndex === 0
                              ? <th key={cellIndex} scope="row">{cell}</th>
                              : <td key={cellIndex}>{cell}</td>,
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
              : null}
            {section.paras?.map((para, index) => (
              <p key={index} id={section.id === "how-the-match-is-made" && index === 0 ? "your-photo-stays-yours" : undefined}>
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
              <a className="ss-primary ss-primary-link" href="#find-your-match">{t.primaryReady}</a>
            }
          />
        ) : null}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
