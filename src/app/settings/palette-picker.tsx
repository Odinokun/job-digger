"use client";

import { Label, Radio, RadioGroup } from "@heroui/react";
import { useTranslations } from "next-intl";

import { type ColorScheme, type Palette, palettesOf } from "@/lib/theme";

interface PalettePickerProps {
  scheme: ColorScheme;
  value: Palette;
  onChange: (palette: Palette) => void;
}

/** Translation keys of the palette names: next-intl keys have no hyphens here. */
const NAME_KEYS: Record<Palette, string> = {
  ink: "ink",
  gruvbox: "gruvbox",
  "gruvbox-hard": "gruvboxHard",
  "gruvbox-soft": "gruvboxSoft",
  "catppuccin-latte": "catppuccinLatte",
  solarized: "solarized",
};

/**
 * The palettes of one scheme as radio cards.
 *
 * Each card shows a small preview in its own palette: the preview carries
 * `data-theme` and `data-palette`, and the palette's tokens from `globals.css`
 * cascade into it, so the colours are not repeated here and cannot drift from
 * the real theme.
 */
export function PalettePicker({ scheme, value, onChange }: PalettePickerProps) {
  const t = useTranslations("SettingsPage.appearance");

  return (
    <RadioGroup
      value={value}
      onChange={(next) => {
        const palette = palettesOf(scheme).find((item) => item === next);

        if (palette) {
          onChange(palette);
        }
      }}
      // HeroUI puts `mt-4` on every radio of a group (components/radio-group.css):
      // the cards have their own gap.
      className="flex flex-col gap-2 **:data-[slot=radio]:mt-0"
    >
      <Label>{t(scheme === "light" ? "lightPalette" : "darkPalette")}</Label>

      <div className="grid gap-2">
        {palettesOf(scheme).map((palette) => (
          <Radio key={palette} value={palette}>
            <Radio.Content className="flex w-full items-center gap-3 rounded-md border border-border bg-surface p-2 pr-3 transition-colors data-[selected=true]:border-accent">
              <PalettePreview scheme={scheme} palette={palette} />
              <span className="grow">
                {t(`palettes.${NAME_KEYS[palette]}`)}
              </span>
              {/* Round, not the library's `rounded-lg`: with our 4 px radius that
                  is a square, and the card would read as a checkbox. */}
              <Radio.Control className="rounded-full">
                <Radio.Indicator className="before:rounded-full" />
              </Radio.Control>
            </Radio.Content>
          </Radio>
        ))}
      </div>
    </RadioGroup>
  );
}

/**
 * A miniature of the palette: text on the page background, then the button,
 * attention, success, danger and "new" colours.
 */
function PalettePreview({
  scheme,
  palette,
}: {
  scheme: ColorScheme;
  palette: Palette;
}) {
  return (
    <span
      aria-hidden="true"
      data-theme={scheme}
      data-palette={palette}
      className="flex h-10 w-24 shrink-0 flex-col overflow-hidden rounded-sm border border-border bg-background"
    >
      <span className="flex grow items-center px-1.5 text-xs font-semibold text-foreground">
        Aa
      </span>
      <span className="flex h-2.5">
        <span className="grow bg-accent" />
        <span className="grow bg-highlight" />
        <span className="grow bg-success" />
        <span className="grow bg-danger" />
        <span className="grow bg-info" />
      </span>
    </span>
  );
}
