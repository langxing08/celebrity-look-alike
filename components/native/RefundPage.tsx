// The refund policy: the paid report's refund promise, in the approved words.
import raw from "@/content/refund.json";
import { LegalPage, type LegalContent } from "./legal";

const content = raw as unknown as LegalContent;

export default function RefundPage() {
  return <LegalPage content={content} route="/refund/" />;
}
