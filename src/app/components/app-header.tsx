import { ArrowRightFromSquare } from "@gravity-ui/icons";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { signOutAction } from "@/app/auth/actions";
import { getPlatformLabels } from "@/app/companies/platform-labels";
import { getViewer } from "@/app/viewer";

import { CheckProgress } from "./check-progress";
import { HeaderAddCompany } from "./header-add-company";
import { IconButton } from "./icon-button";
import { MobileNav } from "./mobile-nav";
import { NavLink } from "./nav-link";
import { getAttentionCount, getUnreadCount } from "./header-counts";

// The order of the sections is fixed (src/app/README.md, "Routes").
// Jobs lives at the root: it is the default page.
const sections = [
  { href: "/", key: "jobs" },
  { href: "/companies", key: "companies" },
  { href: "/history", key: "history" },
  { href: "/settings", key: "settings" },
] as const;

export async function AppHeader() {
  const t = await getTranslations("Nav");
  const platformLabels = getPlatformLabels(
    await getTranslations("CompaniesPage"),
  );
  const [unread, attention, viewer] = await Promise.all([
    getUnreadCount(),
    getAttentionCount(),
    getViewer(),
  ]);
  // The number next to a menu item only when it is not zero: unread next to
  // Jobs, companies needing attention next to Companies (task 6.11).
  const counts: Partial<Record<(typeof sections)[number]["key"], number>> = {
    jobs: unread > 0 ? unread : undefined,
    companies: attention > 0 ? attention : undefined,
  };

  const items = sections.map((section) => ({
    href: section.href,
    label: t(section.key),
    count: counts[section.key],
    // The number next to Companies is a separate link straight to Needs
    // attention. The name itself leads to Tracked as usual: otherwise, as long as
    // any page went unread, Companies would open away from where companies are added.
    countLink:
      section.key === "companies"
        ? {
            href: "/companies?tab=attention",
            label: t("attentionCount", { count: attention }),
          }
        : undefined,
  }));

  return (
    // Sticky with an opaque background on every width (src/app/README.md,
    // "Components"). The background must stay opaque: on an iPhone Home Screen
    // app it is what keeps the iOS 26 status bar blur off the header.
    <header className="sticky top-0 z-30 border-b bg-background">
      {/* The width matches `main` in layout.tsx: the menu has to stand above the
          content, not above another column. */}
      <div className="mx-auto flex max-w-5xl items-center gap-8 px-6">
        {/* "Job Digger" is the product name and is not translated. */}
        <Link
          href="/"
          className="py-3 font-brand text-xl font-semibold whitespace-nowrap"
        >
          Job Digger
        </Link>
        {/* From the md width the menu is in the header; on a narrower screen it
            does not fit and hides behind a burger (UI audit, A1). */}
        <nav
          aria-label={t("ariaLabel")}
          className="hidden items-center gap-6 md:flex"
        >
          {items.map((item) => (
            <NavLink key={item.href} {...item} />
          ))}
        </nav>
        {/* One group on the right edge: `ml-auto` on the indicator alone lost its
            effect where the indicator is hidden. `relative` holds the indicator
            that only screen readers see below lg. The buttons are 8px apart, as in a
            vacancy row; the indicator is text and stands further from them. */}
        <div className="relative ml-auto flex items-center gap-4">
          <CheckProgress />
          <div className="flex items-center gap-2">
            <HeaderAddCompany platformLabels={platformLabels} />
            <MobileNav label={t("menu")} items={items} />
            {/* Only online, with a session: locally there is no sign-in. */}
            {viewer.signInOn && viewer.user && (
              <form action={signOutAction}>
                <IconButton
                  type="submit"
                  label={t("signOut")}
                  variant="tertiary"
                  size="sm"
                >
                  <ArrowRightFromSquare />
                </IconButton>
              </form>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
