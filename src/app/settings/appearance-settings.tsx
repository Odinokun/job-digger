"use client";

import { useState, useTransition } from "react";

import type { ColorScheme, Palette, ThemePreference } from "@/lib/theme";

import { setPaletteAction, setThemeAction } from "./actions";
import { type Appearance, applyAppearance } from "./apply-appearance";
import { PalettePicker } from "./palette-picker";
import { ThemeSwitcher } from "./theme-switcher";

interface AppearanceSettingsProps {
  /** What the cookies hold: the server read them in `page.tsx`. */
  current: Appearance;
}

/**
 * The mode (Light / Dark / System) and the palette of each scheme.
 *
 * Light and Dark show the four palettes of that scheme; System shows both sets
 * side by side, because the page switches between them with the system.
 *
 * Every change does two different things. The **client** changes the look - it
 * sets `data-theme` and `data-palette` on `<html>` at once, without waiting for
 * the network. The **server** remembers the choice in cookies so that it
 * survives a reload. Relying on a re-render of the root layout is not an option
 * here: the attributes are on `<html>`, and a script owns them, not React
 * (`theme-script.tsx`).
 */
export function AppearanceSettings({ current }: AppearanceSettingsProps) {
  // Controlled: the shown value has to change at once, not after the server
  // confirms the cookie write.
  const [appearance, setAppearance] = useState<Appearance>(current);
  const [, startSaving] = useTransition();

  function chooseMode(mode: ThemePreference) {
    const next = { ...appearance, mode };

    setAppearance(next);
    applyAppearance(next);
    startSaving(async () => {
      await setThemeAction(mode);
    });
  }

  function choosePalette(scheme: ColorScheme, palette: Palette) {
    const next = { ...appearance, [scheme]: palette };

    setAppearance(next);
    applyAppearance(next);
    startSaving(async () => {
      await setPaletteAction(scheme, palette);
    });
  }

  const schemes: ColorScheme[] =
    appearance.mode === "system" ? ["light", "dark"] : [appearance.mode];

  return (
    <div className="flex flex-col gap-6">
      <ThemeSwitcher selected={appearance.mode} onChange={chooseMode} />

      <div className="grid max-w-2xl gap-6 sm:grid-cols-2">
        {schemes.map((scheme) => (
          <PalettePicker
            key={scheme}
            scheme={scheme}
            value={appearance[scheme]}
            onChange={(palette) => choosePalette(scheme, palette)}
          />
        ))}
      </div>
    </div>
  );
}
