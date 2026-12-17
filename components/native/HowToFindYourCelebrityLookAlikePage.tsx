// The step-by-step guide: how to find your celebrity look alike, in the
// site's own words. It renders through the same shared document renderer as
// /how-does-celebrity-look-alike-work/ — the site's header, footer, type,
// palette and section components — so the two guides read as one family.
import raw from "@/content/how-to-find-your-celebrity-look-alike.json";
import { LegalPage, type LegalContent } from "./legal";

const content = raw as unknown as LegalContent;

export default function HowToFindYourCelebrityLookAlikePage() {
  return <LegalPage content={content} route="/how-to-find-your-celebrity-look-alike/" />;
}
