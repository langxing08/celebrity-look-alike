// The terms of use: personal, non-commercial fun, no accuracy guarantee, no
// affiliation. The approved copy renders whole, in order.
import raw from "@/content/terms.json";
import { LegalPage, type LegalContent } from "./legal";

const content = raw as unknown as LegalContent;

export default function TermsPage() {
  return <LegalPage content={content} route="/terms/" />;
}
