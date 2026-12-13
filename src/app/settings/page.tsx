import { cookies } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";

import { TitleCheckProgress } from "@/app/components/check-progress";
import { isSupportedLocale, defaultLocale } from "@/i18n/config";
import {
  paletteCookieName,
  parsePalette,
  parseThemePreference,
  THEME_COOKIE_NAME,
} from "@/lib/theme";
import { getDb } from "@/server/db/client";
import { getCurrentUser } from "@/app/viewer";
import { getSettings } from "@/server/settings/settings";

import { AutoCheckIntervalPicker } from "./auto-check-interval-picker";
import { CsvExport } from "./csv-export";
import { CsvImport } from "./csv-import";
import { AppearanceSettings } from "./appearance-settings";
import { LanguageSwitcher } from "./language-switcher";

export default async function SettingsPage() {
  const t = await getTranslations("SettingsPage");

  // The theme script reads the same cookies to set the look. Here they are needed
  // only so the switches open on the current values.
  const store = await cookies();
  const appearance = {
    mode: parseThemePreference(store.get(THEME_COOKIE_NAME)?.value),
    light: parsePalette("light", store.get(paletteCookieName("light"))?.value),
    dark: parsePalette("dark", store.get(paletteCookieName("dark"))?.value),
  };

  const locale = await getLocale();
  const db = getDb();
  const settings = await getSettings(db, (await getCurrentUser()).id);

  return (
    <>
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="font-display text-3xl font-semibold tracking-tight">
          {t("title")}
        </h1>
        <TitleCheckProgress />
      </div>

      <section className="mt-8 flex flex-col gap-3">
        <h2 className="font-display text-lg font-semibold tracking-tight">
          {t("appearance.title")}
        </h2>
        <AppearanceSettings current={appearance} />
      </section>

      <section className="mt-8 flex flex-col gap-3">
        <h2 className="font-display text-lg font-semibold tracking-tight">
          {t("language.title")}
        </h2>
        <LanguageSwitcher
          // `getLocale` returns what `i18n/request.ts` decided - a string, while
          // the switch needs one of the known languages.
          current={isSupportedLocale(locale) ? locale : defaultLocale}
        />
      </section>

      <section className="mt-8 flex flex-col gap-3">
        <h2 className="font-display text-lg font-semibold tracking-tight">
          {t("autoCheck.title")}
        </h2>
        <AutoCheckIntervalPicker current={settings.autoCheckIntervalHours} />
      </section>

      <section className="mt-8 flex flex-col gap-3">
        <h2 className="font-display text-lg font-semibold tracking-tight">
          {t("export.title")}
        </h2>
        <CsvExport />
      </section>

      <section className="mt-8 flex flex-col gap-3">
        <h2 className="font-display text-lg font-semibold tracking-tight">
          {t("import.title")}
        </h2>
        <CsvImport />
      </section>
    </>
  );
}
