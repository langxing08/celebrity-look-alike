"use client";

// The site's shared chrome: the skip link, one header and one footer every
// page renders. The pages (server components) pass the approved config as a
// prop — this file never imports lib/site-config — and every word it writes
// comes from lib/ui-strings.ts. The nav row, the aria-current, the phone
// menu and the footer columns are the platform kit's (components/Layout.tsx);
// the look lives in app/globals.css.

import { usePathname } from "next/navigation";
import { AccountArea } from "@/components/AccountArea";
import { Brand, Footer, Header } from "@/components/Layout";
import { uiStringsFor } from "@/lib/ui-strings";
import type { SiteConfig } from "@/lib/site-config";

/** Compare a link's href with the current path, ignoring trailing slashes. */
function samePath(href: string, path: string): boolean {
  const norm = (p: string) => {
    const withLeading = (p || "/").trim().startsWith("/") ? (p || "/").trim() : `/${(p || "/").trim()}`;
    return withLeading.replace(/\/+$/, "") || "/";
  };
  return norm(href) === norm(path);
}

/** First focusable element on every page: jumps past the header to the
 * page's content (on the home page, to the tool). */
export function SkipLink({ config, className }: { config: SiteConfig; className?: string }) {
  const t = uiStringsFor(config.language);
  return (
    <a className={className ? `ss-skip ${className}` : "ss-skip"} href="#main">
      {t.skipToContent}
    </a>
  );
}

/** The header row: config.nav, then Contact, so every page is one click from
 * the bar and the current page reads in gold. The brand is the way home. */
export function SiteHeader({
  config,
  currentPath,
  className,
}: {
  config: SiteConfig;
  /** The page's path when the server knows it; usePathname fills it in after
   * hydration, and on its own when the prop is absent. */
  currentPath?: string;
  className?: string;
}) {
  const pathname = usePathname();
  const route = currentPath ?? pathname ?? "/";
  const t = uiStringsFor(config.language);
  const contact = (config.footerGroups ?? [])
    .flatMap((group) => group.links)
    .find((link) => link.href === "/contact/");
  const items = [...config.nav];
  if (contact && !items.some((link) => link.href === contact.href)) items.push(contact);
  return (
    <Header
      className={className}
      menuLabel={t.menuLabel}
      // The account area sits at the header's right end. This launch connects
      // no Google sign-in, so it renders its own "Sign-in coming soon" state
      // (GET /api/auth/config answers sign_in_ready:false) until sign-in is
      // ready, and links into /api/auth only then.
      actions={<AccountArea />}
      brand={
        <Brand
          name={config.brandName}
          href="/"
          logo={config.brandLogo ? <img src={config.brandLogo} alt="" width={32} height={32} /> : undefined}
        />
      }
      links={items.map((link) => (
        <a
          key={link.href}
          href={link.href}
          aria-current={samePath(link.href, route) ? "page" : undefined}
        >
          {link.label}
        </a>
      ))}
    />
  );
}

/** The footer: the approved groups as columns, the site's own note and the
 * entertainment disclaimer as the small print. */
export function SiteFooter({ config, className }: { config: SiteConfig; className?: string }) {
  const t = uiStringsFor(config.language);
  return (
    <Footer
      className={className}
      smallprint={
        <>
          <span>{config.footerNote}</span>
          <span className="ss-footer-disclaimer">{t.footerDisclaimer}</span>
        </>
      }
    >
      {(config.footerGroups ?? []).map((group) => (
        <div key={group.title} className="ss-footer-group">
          <h2 className="ss-footer-title">{group.title}</h2>
          <ul className="ss-footer-links">
            {group.links.map((link) => (
              <li key={link.href}>
                <a href={link.href}>{link.label}</a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Footer>
  );
}
