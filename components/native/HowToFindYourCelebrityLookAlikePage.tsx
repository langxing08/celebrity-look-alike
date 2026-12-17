// The how-to guide: the steps to find your celebrity look alike, in the
// site's own words. It renders through the same shared document renderer as
// the methodology guide (/how-does-celebrity-look-alike-work/) and the legal
// pages, so it keeps the site's header, footer, type and column, and shows
// the content's own common questions at the end.
import raw from "@/content/how-to-find-your-celebrity-look-alike.json";
import { LegalPage, type LegalContent } from "./legal";

const content = raw as unknown as LegalContent;

export default function HowToFindYourCelebrityLookAlikePage() {
  return <LegalPage content={content} route="/how-to-find-your-celebrity-look-alike/" />;
}
