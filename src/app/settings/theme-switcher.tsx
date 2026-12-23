"use client";

import { Display, Moon, Sun } from "@gravity-ui/icons";
import { ToggleButton, ToggleButtonGroup } from "@heroui/react";
import { useTranslations } from "next-intl";

import { THEME_PREFERENCES, type ThemePreference } from "@/lib/theme";

interface ThemeSwitcherProps {
  selected: ThemePreference;
  onChange: (preference: ThemePreference) => void;
}

const ICONS = {
  light: Sun,
  dark: Moon,
  system: Display,
} as const;

/**
 * The mode choice: Light, Dark or System.
 *
 * Controlled: `appearance-settings.tsx` owns the choice, because the palette
 * cards below depend on it.
 *
 * `disallowEmptySelection` is required: without it HeroUI lets the selection be
 * cleared, leaving no button pressed, and there is no such thing as "no theme".
 */
export function ThemeSwitcher({ selected, onChange }: ThemeSwitcherProps) {
  const t = useTranslations("SettingsPage.appearance");

  return (
    <div className="flex flex-col gap-2">
      <ToggleButtonGroup
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={new Set([selected])}
        onSelectionChange={(keys) => {
          const [first] = [...keys];

          // Keys arrive as `Key`, that is a string or a number: narrow them to the
          // known values instead of relying on the types matching.
          if (
            typeof first === "string" &&
            THEME_PREFERENCES.includes(first as ThemePreference)
          ) {
            onChange(first as ThemePreference);
          }
        }}
        aria-label={t("label")}
      >
        {THEME_PREFERENCES.map((preference, index) => {
          const Icon = ICONS[preference];

          return (
            <ToggleButton key={preference} id={preference}>
              {index > 0 ? <ToggleButtonGroup.Separator /> : null}
              {/* With the icons the Ukrainian buttons are 320 px wide, and a phone
                  of 360 px has 312 px for them: narrow phones get the words only. */}
              <Icon className="max-[24rem]:hidden" />
              {t(preference)}
            </ToggleButton>
          );
        })}
      </ToggleButtonGroup>

      <p className="text-hint text-muted">{t("systemHint")}</p>
    </div>
  );
}
