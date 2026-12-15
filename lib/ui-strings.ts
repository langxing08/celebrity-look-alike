// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.
// A new language is then a data change: add its entry below and its pages
// under /{code}/, and no component changes.

/** Every string the site's own code uses, in the primary language. */
const primary = {
  // Chrome
  skipToContent: "Skip to content",
  menuLabel: "Menu",
  menuOpen: "Open menu",
  menuClose: "Close menu",

  // Celebrity match tool — input
  toolLabel: "Celebrity look alike matcher",
  dropAria: "Upload a selfie",
  dropLabel: "Upload a selfie, straight-on and well lit.",
  dropHint: "Your photo never leaves your browser.",
  choose: "Choose file",
  chooseChange: "Choose a different photo",
  fileChosenOne: "1 photo chosen",
  fileTooLarge: "That file is over 10 MB. Pick a smaller one.",
  fileNotImage: "That file is not a photo. Pick a JPG or PNG.",
  demoIntro: "No photo handy? Try a demo face",
  demoAria: "Try the demo face {name}",
  demoNone: "Choose a demo face (optional)",
  demoOption: "{name} (demo face)",
  primaryNotReady: "Add a selfie first",
  primaryReady: "Find out who I look like",
  primaryWorking: "Matching…",
  cancel: "Cancel",
  reset: "Start over",
  previewAria: "Preview of the photo you chose",
  replace: "Replace photo",

  // Working state
  stageModel: "Loading the face model",
  stageFace: "Looking for your face",
  stageFeatures: "Reading your features",
  stageRank: "Ranking the reference library",
  stageModelNote: "The face model downloads once; runs after that are quicker.",
  readingFaceFound: "face found",
  readingEmbedding: "features read",
  readingRanked: "ranked {n}",
  workingLine: "Working on your photo now — everything stays on this device.",

  // Status strip
  statusIdle: "Your photo stays yours.",
  statusIdleLine: "The match runs in this tab: nothing is uploaded, stored or sent.",
  statusWorking: "Match in progress — nothing leaves this device.",
  statusDone: "Matched. Nothing left this device.",
  statusCancelled: "Cancelled — nothing was stored.",

  // Errors
  errorNoFace: "No face found in that photo",
  errorNoFaceFix: "Try a straight-on photo in good light: no sunglasses, no heavy shadow, one face only.",
  errorMultiFace: "That photo has more than one face",
  errorMultiFaceFix: "Crop to one person and try again — the tool never guesses between faces.",
  errorGeneric: "The match could not finish",
  errorGenericFix: "Try again, or use one of the demo faces below.",
  retry: "Try another photo",
  tryDemo: "Try a demo face instead",

  // Results
  resultsTitle: "Your closest celebrity twins",
  similarity: "Similarity",
  filterAll: "All",
  filterWomen: "Women",
  filterMen: "Men",
  filterAria: "Filter the matches",
  closestOn: "Closest on",
  regionFace: "overall face proportions",
  regionEyes: "eye spacing",
  regionNose: "nose length",
  regionBrows: "brow line",
  medalAria: "Rank {rank}",
  avatarAlt: "{name}, reference portrait",
  wikiAria: "{name} on Wikipedia",
  wikiLabel: "Wikipedia",
  creditsTitle: "Reference portraits",
  creditsNote: "Bundled portraits from Wikimedia Commons; each stays on this page.",

  // Face reading strip
  faceReadingTitle: "Your face, read for fun",
  faceReadingNote: "A light-hearted estimate from the same face measurements — not a scientific reading.",
  faceShape: "Face shape",
  eyeType: "Eye shape",
  eyeColour: "Eye colour",
  skinTone: "Skin tone",
  funEstimate: "fun estimate",

  // Symmetry and proportion readings (face-attractiveness-test variant)
  symmetryTitle: "Your symmetry and proportion readings",
  symmetryLabel: "Mirror alignment",
  symmetryUnavailable: "not measured",
  symmetryNote: "Read from one straight-on photo, on this device: how closely your left and right sides mirror each other, and the ratios between your features. These are geometric measurements — not a beauty score, and beauty research itself treats symmetry as a minor factor at most.",
  propFaceRatio: "Face width ÷ height",
  propEyeSpacing: "Eye spacing",
  propNoseLength: "Nose length",
  propBrowTilt: "Brow tilt",
  propFaceRatioNote: "classic proportion ratio",
  propEyeSpacingNote: "pupil-to-pupil ÷ face width",
  propNoseLengthNote: "bridge ÷ face height",
  propBrowTiltNote: "degrees from level",
  matcherHandoff: "Curious who these proportions resemble? The celebrity look alike matcher reads the same face on this device and ranks your closest twins.",
  matcherHandoffCta: "Run the look alike matcher",

  // Honesty framing
  disclaimer: "Entertainment only — a similarity score compares face geometry for fun; it is not a probability, an accuracy claim or identity verification.",
  footerDisclaimer: "Entertainment only. Not for identification.",
  challengeInitials: "Your initials (optional)",

  // Export and share
  downloadSquare: "Download result card",
  downloadStory: "Download story card",
  share: "Share result",
  shareCopied: "Copied — paste it anywhere",
  shareUnsupported: "Your browser cannot share files — the card download works instead.",
  cardReady: "Result card built from your run",
  cardSampleAlt: "Sample result card from a demo-face run, built by this site's own pipeline",
  cardSampleCredit: "Drawn by this site's own pipeline from the demo face Ava — a synthetic portrait, not a real person.",
  challengeIntro: "Post your score without the photo",
  challengeCopy: "Copy challenge link",
  challengeCopied: "Challenge link copied",
  challengeBeat: "{name} scored {score}%. Think you can beat that?",
  challengeCta: "Try with your own photo",

  // Contact form
  cfLegend: "Send a message",
  cfName: "Your name",
  cfNamePh: "Alex",
  cfEmail: "Email",
  cfEmailPh: "you@example.com",
  cfEmailInvalid: "Enter a valid email so we can reply.",
  cfMessage: "Message",
  cfMessagePh: "What do you want to tell us?",
  cfMessageInvalid: "Write a few words so we know what to answer.",
  cfSend: "Send message",
  cfSending: "Sending…",
  cfSuccess: "Message sent — thank you. Most messages get a reply within a few days.",
  cfError: "The message could not be sent — check the fields and try again.",
  cfRequired: "Required",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {
};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill a string's {placeholders} with the given values. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}
