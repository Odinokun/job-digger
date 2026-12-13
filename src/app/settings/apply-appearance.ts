import type { ColorScheme, Palette, ThemePreference } from "@/lib/theme";

/**
 * Everything Settings knows about the look: the mode and a palette per scheme.
 * Each palette has passed `parsePalette` for its scheme.
 */
export interface Appearance {
  mode: ThemePreference;
  light: Palette;
  dark: Palette;
}

/**
 * Sets the theme and the palette on `<html>` - the same as the inline script
 * does on load (`theme-script.tsx`).
 *
 * For System the attribute is not removed but replaced at once with the
 * computed scheme: HeroUI's dark tokens live under `[data-theme="dark"]`, so
 * without the attribute the page would turn light even on a dark system.
 *
 * The palette is set first: both changes land before the next paint, and the
 * theme E2E scenario counts only `data-theme` changes.
 */
export function applyAppearance(appearance: Appearance): void {
  const root = document.documentElement;
  const scheme: ColorScheme =
    appearance.mode === "system"
      ? systemPrefersDark()
        ? "dark"
        : "light"
      : appearance.mode;

  root.dataset.palette = appearance[scheme];

  if (root.dataset.theme !== scheme) {
    root.dataset.theme = scheme;
  }
}

/**
 * Whether the operating system asks for the dark theme.
 *
 * `matchMedia` cannot simply be asked: at that moment the page may have declared
 * a scheme itself - in the dark theme HeroUI's own `color-scheme: dark` does
 * that - and browsers report `prefers-color-scheme` taking the declared scheme
 * into account. Then switching Dark → System on a light system would keep the
 * dark theme, and the other way round.
 *
 * So for the duration of the read the scheme is explicitly declared as "we
 * support both" (`light dark`), and the answer describes the system again, not
 * the page. Reading the computed style between the write and the query makes
 * the browser recalculate styles before we ask.
 */
function systemPrefersDark(): boolean {
  const root = document.documentElement;
  const previous = root.style.colorScheme;

  root.style.colorScheme = "light dark";
  // A deliberate read to force a style recalculation; the result is not needed.
  void getComputedStyle(root).colorScheme;

  const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;

  root.style.colorScheme = previous;

  return dark;
}
