import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import ContactPage from "./ContactPage";
import CookiesPage from "./CookiesPage";
import PrivacyPage from "./PrivacyPage";
import TermsPage from "./TermsPage";
import FaceSimilarityTestPage from "./FaceSimilarityTestPage";
import FaceAttractivenessTestPage from "./FaceAttractivenessTestPage";
import WhatCelebrityDoILookLikePage from "./WhatCelebrityDoILookLikePage";
import WhoDoILookLikePage from "./WhoDoILookLikePage";
import CelebrityLookAlikeGeneratorPage from "./CelebrityLookAlikeGeneratorPage";
import HowItWorksPage from "./HowItWorksPage";
import HowToFindYourCelebrityLookAlikePage from "./HowToFindYourCelebrityLookAlikePage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/privacy/": PrivacyPage,
  "/terms/": TermsPage,
  "/face-similarity-test/": FaceSimilarityTestPage,
  "/face-attractiveness-test/": FaceAttractivenessTestPage,
  "/what-celebrity-do-i-look-like/": WhatCelebrityDoILookLikePage,
  "/who-do-i-look-like/": WhoDoILookLikePage,
  "/celebrity-look-alike-generator/": CelebrityLookAlikeGeneratorPage,
  "/how-does-celebrity-look-alike-work/": HowItWorksPage,
  "/how-to-find-your-celebrity-look-alike/": HowToFindYourCelebrityLookAlikePage,
};

