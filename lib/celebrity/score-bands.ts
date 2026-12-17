/** Score bands for the reading-your-score ledger (the comp's dataGrid:
 *  "score bands as ledger rows on a surface tone step", cards on a phone).
 *
 *  Derived from the one shared score mapping in lib/celebrity/engine.ts —
 *  score = 100 − (distance − 0.35) × 150, clamped 20–96 — so every range
 *  here is a window of that same mapping, worded as an entertainment read
 *  and never a verdict. Pages import from this file so the ranges cannot
 *  drift between copy and ledger. */

export type ScoreBand = {
  /** Inclusive lower bound of the similarity % window. */
  from: number;
  /** Inclusive upper bound of the similarity % window. */
  to: number;
  /** The band as the ledger prints it ("75–89%"). */
  range: string;
  label: string;
  note: string;
};

export const SCORE_BANDS: readonly ScoreBand[] = [
  {
    from: 90,
    to: 96,
    range: "90–96%",
    label: "Twin territory",
    note: "The descriptor sits nearly on top of theirs — friends will see it too.",
  },
  {
    from: 75,
    to: 89,
    range: "75–89%",
    label: "A strong match",
    note: "Several landmark distances lean the same way; the cast is theirs.",
  },
  {
    from: 60,
    to: 74,
    range: "60–74%",
    label: "A family resemblance",
    note: "Some proportions line up; the overall read does not.",
  },
  {
    from: 20,
    to: 59,
    range: "20–59%",
    label: "A distant cousin",
    note: "The geometry disagrees — a brighter, face-on selfie can lift it.",
  },
];
