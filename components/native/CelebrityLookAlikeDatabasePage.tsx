// The database guide: what celebrity face libraries tools match against, and
// how a visitor can verify one. It renders through the same shared document
// renderer as the methodology guide (/how-does-celebrity-look-alike-work/)
// and the how-to guide, so it keeps the site's header, footer, type and
// reading column, and shows the content's own common questions at the end.
// Pure content page — no tool, sign-in, upload or price of its own.
import raw from "@/content/celebrity-look-alike-database.json";
import { LegalPage, type LegalContent } from "./legal";

const content = raw as unknown as LegalContent;

export default function CelebrityLookAlikeDatabasePage() {
  return <LegalPage content={content} route="/celebrity-look-alike-database/" />;
}
