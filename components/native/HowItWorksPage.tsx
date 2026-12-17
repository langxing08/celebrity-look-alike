// The methodology guide: how the celebrity look alike engine works, step by
// step, in the site's own words. It renders through the same shared document
// renderer as the legal pages, so it keeps the site's header, footer, type
// and column, and shows the content's own common questions at the end.
import raw from "@/content/how-does-celebrity-look-alike-work.json";
import { LegalPage, type LegalContent } from "./legal";

const content = raw as unknown as LegalContent;

export default function HowItWorksPage() {
  return <LegalPage content={content} route="/how-does-celebrity-look-alike-work/" />;
}
