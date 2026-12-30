import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import AboutPage from "./AboutPage";
import HomePage from "./HomePage";
import ActorsPage from "./ActorsPage";
import CelebrityLookAlikeGeneratorPage from "./CelebrityLookAlikeGeneratorPage";
import CelebrityLookAlikeAppPage from "./CelebrityLookAlikeAppPage";
import CelebrityLookAlikeDatabasePage from "./CelebrityLookAlikeDatabasePage";
import ContactPage from "./ContactPage";
import CookiesPage from "./CookiesPage";
import FaceAttractivenessTestPage from "./FaceAttractivenessTestPage";
import FaceSimilarityTestPage from "./FaceSimilarityTestPage";
import HowItWorksPage from "./HowItWorksPage";
import HowToFindYourCelebrityLookAlikePage from "./HowToFindYourCelebrityLookAlikePage";
import PricingPage from "./PricingPage";
import PrivacyPage from "./PrivacyPage";
import RefundPage from "./RefundPage";
import TermsPage from "./TermsPage";
import WhatCelebrityDoILookLikePage from "./WhatCelebrityDoILookLikePage";
import WhoDoILookLikePage from "./WhoDoILookLikePage";
import WhosMyLookAlikeCelebrityPage from "./WhosMyLookAlikeCelebrityPage";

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
  "/about/": AboutPage,
  "/celebrity-look-alike-actors/": ActorsPage,
  "/celebrity-look-alike-generator/": CelebrityLookAlikeGeneratorPage,
  "/celebrity-look-alike-app/": CelebrityLookAlikeAppPage,
  "/celebrity-look-alike-database/": CelebrityLookAlikeDatabasePage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/face-attractiveness-test/": FaceAttractivenessTestPage,
  "/face-similarity-test/": FaceSimilarityTestPage,
  "/how-does-celebrity-look-alike-work/": HowItWorksPage,
  "/how-to-find-your-celebrity-look-alike/": HowToFindYourCelebrityLookAlikePage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/refund/": RefundPage,
  "/terms/": TermsPage,
  "/what-celebrity-do-i-look-like/": WhatCelebrityDoILookLikePage,
  "/who-do-i-look-like/": WhoDoILookLikePage,
  "/whos-my-look-alike-celebrity/": WhosMyLookAlikeCelebrityPage,
};

