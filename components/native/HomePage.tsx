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

export default function HomePage() {
  const t = uiStringsFor("en");
  const how = content.sections.find((s) => s.id === "how-it-works");
  const body = content.sections.filter(
    (s) => s.id !== "how-it-works" && s.id !== "faq" && s.id !== "try-it",
  );
  const closing = content.sections.find((s) => s.id === "try-it");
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
            <p>
              {inline(content.heroText)}
              {quietCta ? (
                <>
                  {" "}
                  <a className="ss-quiet-link" href={quietCta.href}>{quietCta.label}</a>
                </>
              ) : null}
            </p>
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
          <Section id={how.id} title={how.title} lead={how.body}>
            <Points
              ordered
              items={how.steps?.map((s) => ({ key: s.title, title: s.title, text: s.body })) ?? []}
            />
          </Section>
        ) : null}

        {body.map((section) => (
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            lead={isMultiPara(section.body) ? undefined : section.lead ?? section.body}
          >
            {isMultiPara(section.body)
              ? paragraphsOf(section.body)
              : section.lead
                ? section.body
                : undefined}
            {section.items?.length
              ? (
                <Points
                  items={section.items.map((item) => ({
                    key: item.title,
                    title: item.title,
                    text: item.body,
                  }))}
                />
              )
              : null}
          </Section>
        ))}

        {content.faq?.length ? (
          <Section id="faq" title="Common questions">
            <Faq
              items={content.faq.map((item) => ({ key: item.question, question: item.question, answer: item.answer }))}
            />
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
