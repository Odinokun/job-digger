import {
  DARK_PALETTES,
  DEFAULT_PALETTE,
  DEFAULT_THEME,
  LIGHT_PALETTES,
  paletteCookieName,
  THEME_COOKIE_NAME,
} from "@/lib/theme";

/**
 * Code that sets the theme before the page's first paint.
 *
 * **This script owns the `data-theme` attribute, not React.** If the layout
 * rendered it from the cookie, there would be two owners in conflict: a Server
 * Action that writes the cookie makes Next re-render the root layout on the
 * client, and that render would put the attribute back to the server value -
 * removing what the switch has just set. On screen this looked like a flash: the
 * theme turned on for a split second and went back.
 *
 * So `<html>` is sent without `data-theme`, and this script sets it itself - on
 * load and for all three modes. The same goes for `data-palette`: the palette
 * of the scheme on screen, from the `theme-light` or `theme-dark` cookie
 * (`lib/theme.ts`), Ink when the cookie is missing or holds anything else.
 *
 * The script is rendered **always**, not conditionally. Otherwise it would
 * appear in the tree during a client render, and React does not execute such
 * tags and warns about it in the console ("Encountered a script tag while
 * rendering React component").
 *
 * The cost: without JavaScript the theme is always light.
 *
 * Why a script at all, and not a media query in CSS: in `@heroui/styles@3.2.7`
 * the dark tokens are declared with the selectors `.dark, [data-theme="dark"],
 * :host(.dark), :host([data-theme="dark"])`, and `prefers-color-scheme` does not
 * appear in the file once. Repeating the library's whole set of variables under a
 * media query would be impossible to maintain.
 */
const APPLY_THEME = `
(function () {
  try {
    var query = window.matchMedia("(prefers-color-scheme: dark)");
    var palettes = ${JSON.stringify({ light: LIGHT_PALETTES, dark: DARK_PALETTES })};
    var paletteCookies = ${JSON.stringify({ light: paletteCookieName("light"), dark: paletteCookieName("dark") })};

    function cookie(name, fallback) {
      var parts = document.cookie.split("; ");

      for (var i = 0; i < parts.length; i++) {
        var separator = parts[i].indexOf("=");

        if (parts[i].slice(0, separator) === name) {
          return decodeURIComponent(parts[i].slice(separator + 1));
        }
      }

      return fallback;
    }

    function apply() {
      var root = document.documentElement;
      var choice = cookie("${THEME_COOKIE_NAME}", "${DEFAULT_THEME}");
      var scheme =
        choice === "light" || choice === "dark"
          ? choice
          : query.matches
            ? "dark"
            : "light";
      var palette = cookie(paletteCookies[scheme], "${DEFAULT_PALETTE}");

      // The palette first: both land before the next paint, and only a real
      // change of the scheme touches data-theme.
      root.dataset.palette =
        palettes[scheme].indexOf(palette) === -1 ? "${DEFAULT_PALETTE}" : palette;

      if (root.dataset.theme !== scheme) {
        root.dataset.theme = scheme;
      }
    }

    apply();

    // The system theme can change while the page is open: macOS switching to
    // dark in the evening should not wait for a reload. The cookie is re-read
    // every time, so after an explicit choice the listener does nothing.
    query.addEventListener("change", apply);
  } catch (error) {
    // If the cookie or matchMedia is unavailable, the light theme from :root
    // stays - showing the page in it is better than breaking the render over looks.
  }
})();
`;

/**
 * The tag with the theme script.
 *
 * A server component: no state, no handlers - only markup the browser runs by
 * itself.
 */
export function ThemeScript() {
  return (
    <script
      // The content is our own constant, built from our own values, not user
      // data: inserting it this way is safe.
      dangerouslySetInnerHTML={{ __html: APPLY_THEME }}
    />
  );
}
