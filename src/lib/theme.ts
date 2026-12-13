/**
 * The UI appearance: what the user chose, not what is on the screen right now.
 *
 * `system` is not a third theme but a refusal to choose: then the operating
 * system sets the theme, and it may change while the app is running.
 */
export const THEME_PREFERENCES = ["light", "dark", "system"] as const;

export type ThemePreference = (typeof THEME_PREFERENCES)[number];

/**
 * Until the user chooses, the theme comes from the system.
 */
export const DEFAULT_THEME: ThemePreference = "system";

/**
 * The name of the cookie with the chosen appearance.
 *
 * A cookie, not the `settings` table: the server reads it in `layout.tsx` and sets
 * `data-theme` already in the SSR HTML, so an explicit choice does not flash on
 * load. A database query on every layout render would not prevent the flash anyway.
 * Besides, the theme is more a property of the device (dark on the phone, light on
 * the monitor) than of the account. The same pattern as the language
 * (`src/i18n/config.ts`).
 */
export const THEME_COOKIE_NAME = "theme";

/**
 * The chosen appearance from an untrusted value.
 *
 * The cookie comes from the client and may hold anything: an unknown value means
 * "the user has not chosen", not an error. The same rule as in
 * `isSupportedLocale` and `parseCompaniesTab`.
 */
export function parseThemePreference(value: unknown): ThemePreference {
  return THEME_PREFERENCES.includes(value as ThemePreference)
    ? (value as ThemePreference)
    : DEFAULT_THEME;
}

/** The scheme on the screen: what `system` resolves to. */
export type ColorScheme = "light" | "dark";

/**
 * The palettes of each scheme, in the order Settings shows them.
 *
 * A palette is a set of colours for one scheme only: a light palette has no dark
 * twin, so the two lists are separate. The tokens of each palette are in
 * `src/app/globals.css`.
 */
export const LIGHT_PALETTES = [
  "ink",
  "gruvbox",
  "catppuccin-latte",
  "solarized",
] as const;

export const DARK_PALETTES = [
  "ink",
  "gruvbox",
  "gruvbox-hard",
  "gruvbox-soft",
] as const;

export type LightPalette = (typeof LIGHT_PALETTES)[number];
export type DarkPalette = (typeof DARK_PALETTES)[number];
export type Palette = LightPalette | DarkPalette;

/** Until the user chooses, both schemes use Ink. */
export const DEFAULT_PALETTE = "ink" satisfies LightPalette & DarkPalette;

const PALETTES: Record<ColorScheme, readonly Palette[]> = {
  light: LIGHT_PALETTES,
  dark: DARK_PALETTES,
};

/**
 * The palettes of one scheme.
 */
export function palettesOf(scheme: ColorScheme): readonly Palette[] {
  return PALETTES[scheme];
}

/**
 * The cookie with the palette of one scheme: `theme-light` or `theme-dark`.
 *
 * Two cookies, because System needs both choices at once: the light palette by
 * day, the dark one at night.
 */
export function paletteCookieName(scheme: ColorScheme): string {
  return `${THEME_COOKIE_NAME}-${scheme}`;
}

/**
 * The palette of a scheme from an untrusted value.
 *
 * A palette of the other scheme is refused like an unknown one: a light palette
 * on the dark scheme would put dark text on a dark background.
 */
export function parsePalette(scheme: ColorScheme, value: unknown): Palette {
  return PALETTES[scheme].includes(value as Palette)
    ? (value as Palette)
    : DEFAULT_PALETTE;
}
