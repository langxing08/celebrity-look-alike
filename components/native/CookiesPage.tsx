// The cookie policy: the tool needs no cookies, and the page says so in the
// approved words. No hero line and no CTA are approved for this page, so it
// opens straight on the document.
import raw from "@/content/cookies.json";
import { LegalPage, type LegalContent } from "./legal";

const content = raw as unknown as LegalContent;

export default function CookiesPage() {
  return <LegalPage content={content} route="/cookies/" />;
}
