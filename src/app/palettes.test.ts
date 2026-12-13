import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  type ColorScheme,
  DARK_PALETTES,
  DEFAULT_PALETTE,
  LIGHT_PALETTES,
} from "../lib/theme.ts";

/**
 * The contrast of every palette except Ink, read straight from `globals.css`.
 *
 * Ink passed the accessibility audit by hand and is written in oklch; the other
 * palettes are written in hex, so the test can compute their contrast itself and
 * a palette cannot drift below WCAG unnoticed. The limit is not rounded: 4.48:1
 * fails 4.5:1.
 */

/**
 * Every base token a palette must set. A token left out would fall back to Ink's
 * value, and an Ink grey on a gruvbox background is exactly the mismatch the
 * contrast pairs below would not see.
 */
const REQUIRED_TOKENS = [
  "background",
  "foreground",
  "surface",
  "surface-secondary",
  "surface-tertiary",
  "overlay",
  "muted",
  "default",
  "default-foreground",
  "segment",
  "field-background",
  "field-foreground",
  "field-placeholder",
  "field-border",
  "border",
  "separator",
  "accent",
  "accent-foreground",
  "accent-hover",
  "default-hover",
  "success",
  "success-foreground",
  "warning",
  "warning-foreground",
  "danger",
  "danger-foreground",
  "info",
  "info-foreground",
  "focus",
  "highlight",
  "highlight-foreground",
  "counter",
  "attention",
] as const;

type Token = (typeof REQUIRED_TOKENS)[number];

/** Text: WCAG 1.4.3. */
const TEXT = 4.5;
/** Field borders, state icons and the focus ring: WCAG 1.4.11. */
const NON_TEXT = 3;

/** Which colour has to stand out against which, and by how much. */
const PAIRS: [Token, Token, number][] = [
  ["foreground", "background", TEXT],
  ["foreground", "surface", TEXT],
  ["foreground", "surface-secondary", TEXT],
  ["foreground", "segment", TEXT],
  ["default-foreground", "default", TEXT],
  ["default-foreground", "default-hover", TEXT],
  ["muted", "background", TEXT],
  ["muted", "surface", TEXT],
  ["field-foreground", "field-background", TEXT],
  ["field-placeholder", "field-background", TEXT],
  ["accent-foreground", "accent", TEXT],
  ["accent-foreground", "accent-hover", TEXT],
  ["success-foreground", "success", TEXT],
  ["warning-foreground", "warning", TEXT],
  ["danger-foreground", "danger", TEXT],
  ["info-foreground", "info", TEXT],
  ["highlight-foreground", "highlight", TEXT],
  // Error text sits on the page and on cards.
  ["danger", "background", TEXT],
  ["danger", "surface", TEXT],
  // The numbers in the header are text on the page background.
  ["counter", "background", TEXT],
  // Orange text and icons: the Unsupported label on a card, the favourite star
  // and the unread marker in lists.
  ["attention", "surface", TEXT],
  ["attention", "background", NON_TEXT],
  ["field-border", "background", NON_TEXT],
  ["field-border", "surface", NON_TEXT],
  ["field-border", "field-background", NON_TEXT],
  // HeroUI draws the ring 2 px away from the control (`--ring-offset-width`),
  // over the background colour, so the ring borders the background, not the
  // button.
  ["focus", "background", NON_TEXT],
  ["focus", "surface", NON_TEXT],
];

const css = readFileSync(new URL("./globals.css", import.meta.url), "utf8");

/** The declarations of one palette block, `var(--x)` resolved inside it. */
function readPalette(
  scheme: ColorScheme,
  palette: string,
): Map<string, string> {
  const selector = `[data-theme="${scheme}"][data-palette="${palette}"]`;
  const start = css.indexOf(`${selector} {`);

  if (start === -1) {
    throw new Error(`globals.css has no ${selector} block`);
  }

  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  const tokens = new Map<string, string>();

  for (const [, name, value] of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
    tokens.set(name, value.trim());
  }

  for (const [name, value] of tokens) {
    const reference = /^var\(--([\w-]+)\)$/.exec(value);

    if (reference) {
      const target = tokens.get(reference[1]);

      if (!target) {
        throw new Error(`${selector}: --${name} points to a missing token`);
      }

      tokens.set(name, target);
    }
  }

  return tokens;
}

/** The relative luminance of an sRGB hex colour (WCAG 2.2 definition). */
function luminance(hex: string): number {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);

  if (!match) {
    throw new Error(`${hex} is not a six-digit hex colour`);
  }

  const [r, g, b] = [0, 2, 4].map((offset) => {
    const channel = parseInt(match[1].slice(offset, offset + 2), 16) / 255;

    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(first: string, second: string): number {
  const [light, dark] = [luminance(first), luminance(second)].sort(
    (a, b) => b - a,
  );

  return (light + 0.05) / (dark + 0.05);
}

const palettes = [
  ...LIGHT_PALETTES.map((palette) => ["light", palette] as const),
  ...DARK_PALETTES.map((palette) => ["dark", palette] as const),
].filter(([, palette]) => palette !== DEFAULT_PALETTE);

describe.each(palettes)("the %s palette %s", (scheme, palette) => {
  it("sets every base token", () => {
    const tokens = readPalette(scheme, palette);

    expect(REQUIRED_TOKENS.filter((token) => !tokens.has(token))).toEqual([]);
  });

  it("meets the WCAG contrast of each pair", () => {
    const tokens = readPalette(scheme, palette);
    const failures = PAIRS.flatMap(([text, background, minimum]) => {
      const ratio = contrast(tokens.get(text)!, tokens.get(background)!);

      return ratio < minimum
        ? [`${text} on ${background}: ${ratio.toFixed(2)} < ${minimum}`]
        : [];
    });

    expect(failures).toEqual([]);
  });
});
