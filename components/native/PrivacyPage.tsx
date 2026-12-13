// The privacy policy: the site's promise, in its own words — the photo never
// leaves the device. The approved copy renders whole, in order.
import raw from "@/content/privacy.json";
import { LegalPage, type LegalContent } from "./legal";

const content = raw as unknown as LegalContent;

export default function PrivacyPage() {
  return <LegalPage content={content} route="/privacy/" />;
}
