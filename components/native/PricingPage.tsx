// /pricing/ — free-first pricing. The free match is the product you can use
// today; the Full Report is the one-time $9.99 purchase, live at checkout
// (if its payment keys are not yet bound the buy link renders its
// non-operational state and checkout answers with a retry notice — the
// price and terms never change with it). One-time price, no billing toggle,
// no struck price. The compare table carries the contract's numbers beside
// the tool's own facts, checked once, dated beside the table.
import { Faq, Plans, PlanCard, Section, inline } from "@/components/Layout";
import { ReportBuyAction } from "@/components/site/ReportBuyAction";
import { CheckoutUnavailableNotice } from "@/components/site/CheckoutUnavailableNotice";
import { SiteFooter, SiteHeader, SkipLink } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import raw from "@/content/pricing.json";

type PricingTable = {
  caption?: string;
  columns: string[];
  rows: { cells: string[]; recordKey?: string }[];
  lastCheckedAt?: string;
};
type PricingSection = {
  id: string;
  title: string;
  body?: string;
  items?: { title: string; body: string }[];
  table?: PricingTable;
};
type PricingContent = {
  h1: string;
  updated?: string;
  heroText: string;
  ctas?: { label: string; href: string; primary?: boolean }[];
  sections: PricingSection[];
  faq: { question: string; answer: string }[];
};

const content = raw as unknown as PricingContent;

function paragraphs(body: string | undefined) {
  if (!body) return null;
  return body
    .split(/\n{2,}/)
    .filter(Boolean)
    .map((para, index) => <p key={index}>{inline(para)}</p>);
}

const checkedDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export default function PricingPage() {
  const cta = content.ctas?.find((c) => c.primary) ?? content.ctas?.[0];
  return (
    <>
      <SkipLink config={siteConfig} />
      <SiteHeader config={siteConfig} currentPath="/pricing/" />
      <main id="main">
        <Section id="pricing-top" className="page-head">
          <h1>{content.h1}</h1>
          <p className="ss-lead">{inline(content.heroText)}</p>
          {cta ? (
            <p className="ss-doc-cta">
              <a className="ss-primary-link" href={cta.href}>{cta.label}</a>
            </p>
          ) : null}
          <CheckoutUnavailableNotice />
        </Section>
        {content.sections.map((section) => {
          if (section.id === "plans" && section.items?.length) {
            const [free, report] = section.items;
            return (
              <Section key={section.id} id={section.id} title={section.title}>
                <Plans>
                  <PlanCard
                    name="Free face match"
                    price="$0"
                    featured
                    features={[
                      "5 ranked matches with similarity scores",
                      "Your shareable result card, square and story",
                      "No account, no sign-up",
                      "Your photo never leaves your device",
                    ]}
                    action={cta ? <a className="ss-primary-link" href={cta.href}>{cta.label}</a> : undefined}
                  >
                    <p>{free.body}</p>
                  </PlanCard>
                  <PlanCard
                    name="Full Report"
                    price="$9.99"
                    period="one time"
                    terms="One-time purchase — pay once, keep the report."
                    features={[
                      "12 ranked matches per report",
                      "Face analysis panel — face shape, eye shape, eye colour, skin tone",
                      "Downloadable PDF",
                      "Actor and K-pop filter views",
                    ]}
                    action={<ReportBuyAction />}
                  >
                    <p>{report.body}</p>
                  </PlanCard>
                </Plans>
              </Section>
            );
          }
          if (section.table) {
            return (
              <Section key={section.id} id={section.id} title={section.title}>
                {paragraphs(section.body)}
                <div className="ss-scroll" tabIndex={0}>
                  <table className="ss-table">
                    {section.table.caption ? <caption>{section.table.caption}</caption> : null}
                    <thead>
                      <tr>
                        {section.table.columns.map((column, index) => (
                          <th key={index} scope="col">{column}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {section.table.rows.map((row, index) => (
                        <tr key={row.recordKey ?? index}>
                          {row.cells.map((cell, cellIndex) =>
                            cellIndex === 0 ? (
                              <th key={cellIndex} scope="row">{cell}</th>
                            ) : (
                              <td key={cellIndex}>{cell}</td>
                            ),
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {section.table.lastCheckedAt ? (
                  <p className="ss-updated">
                    Facts checked <time dateTime={section.table.lastCheckedAt}>{checkedDate(section.table.lastCheckedAt)}</time>.
                  </p>
                ) : null}
              </Section>
            );
          }
          return (
            <Section key={section.id} id={section.id} title={section.title}>
              {paragraphs(section.body)}
            </Section>
          );
        })}
        {content.faq?.length ? (
          <Section id="faq" title="Common questions">
            <Faq
              items={content.faq.map((item) => ({ key: item.question, question: item.question, answer: item.answer }))}
            />
            {content.updated ? (
              <p className="ss-updated">
                Last updated:{" "}
                <time dateTime={new Date(content.updated).toISOString().slice(0, 10)}>{checkedDate(content.updated)}</time>.
              </p>
            ) : null}
          </Section>
        ) : null}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
