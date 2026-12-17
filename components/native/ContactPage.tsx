// The contact page. The visitor came to reach a person: the form sits where
// the eye lands (the left column under the heading, the approved guidance
// beside it, still first on a phone), and the approved copy around it says
// what to send and what this site cannot do. The form is the page's working
// surface, the same system the tool is drawn in.
import { Points, Section, inline } from "@/components/Layout";
import { SiteFooter, SiteHeader, SkipLink } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import raw from "@/content/contact.json";
import ContactForm from "./ContactForm";

type ContactSection = {
  id: string;
  title: string;
  body?: string;
  items?: { title: string; body: string }[];
};

type ContactContent = {
  h1: string;
  heroText?: string;
  updated?: string;
  ctas?: { label: string; href: string; primary?: boolean }[];
  sections: ContactSection[];
};

const content = raw as unknown as ContactContent;

export default function ContactPage() {
  const t = uiStringsFor("en");
  const cta = content.ctas?.find((c) => c.primary) ?? content.ctas?.[0];
  return (
    <>
      <SkipLink config={siteConfig} />
      <SiteHeader config={siteConfig} currentPath="/contact/" />
      <main id="main">
        <Section id="contact-top" className="page-head">
          <h1>{content.h1}</h1>
          {content.heroText ? <p className="ss-lead">{inline(content.heroText)}</p> : null}
          {cta ? (
            <p className="ss-doc-cta">
              <a className="ss-primary-link" href={cta.href}>{cta.label}</a>
            </p>
          ) : null}
        </Section>
        <Section id="contact-body" className="contact-section">
          <article className="contact-article">
            <div className="contact-grid">
            <div className="contact-form-col" aria-labelledby="contact-form-title">
              <ContactForm t={t} path="/contact/" />
            </div>
            <div className="contact-prose">
              {content.sections.map((section) => (
                <section key={section.id} id={section.id} className="contact-topic">
                  <h2>{section.title}</h2>
                  {section.body ? <p>{inline(section.body)}</p> : null}
                  {section.items?.length ? (
                    <Points
                      items={section.items.map((item) => ({ key: item.title, title: item.title, text: item.body }))}
                    />
                  ) : null}
                </section>
              ))}
              {content.updated ? (
                <p className="ss-updated">
                  Last updated:{" "}
                  <time dateTime={new Date(content.updated).toISOString().slice(0, 10)}>{content.updated}</time>.
                </p>
              ) : null}
            </div>
            </div>
          </article>
        </Section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
