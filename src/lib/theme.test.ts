import { describe, expect, it } from "vitest";

import {
  DARK_PALETTES,
  DEFAULT_PALETTE,
  DEFAULT_THEME,
  LIGHT_PALETTES,
  parsePalette,
  parseThemePreference,
  paletteCookieName,
} from "./theme.ts";

describe("parseThemePreference", () => {
  it("keeps every known preference", () => {
    expect(parseThemePreference("light")).toBe("light");
    expect(parseThemePreference("dark")).toBe("dark");
    expect(parseThemePreference("system")).toBe("system");
  });

  it("falls back to the default when the value is unknown", () => {
    // The value comes from a cookie, that is from the client: it may hold anything,
    // and none of it should break the page render.
    for (const value of [
      "Dark",
      "",
      "  light  ",
      "auto",
      42,
      null,
      undefined,
    ]) {
      expect(parseThemePreference(value)).toBe(DEFAULT_THEME);
    }
  });

  it("defaults to the system preference", () => {
    // The app does not decide for the user: until they choose, the theme comes
    // from the operating system settings.
    expect(DEFAULT_THEME).toBe("system");
  });
});

describe("palettes", () => {
  it("offers four palettes per scheme, Ink first", () => {
    expect(LIGHT_PALETTES).toEqual([
      "ink",
      "gruvbox",
      "catppuccin-latte",
      "solarized",
    ]);
    expect(DARK_PALETTES).toEqual([
      "ink",
      "gruvbox",
      "gruvbox-hard",
      "gruvbox-soft",
    ]);
    expect(DEFAULT_PALETTE).toBe("ink");
  });

  it("keeps each scheme's choice in its own cookie", () => {
    // System shows the light palette by day and the dark one at night, so both
    // choices live side by side.
    expect(paletteCookieName("light")).toBe("theme-light");
    expect(paletteCookieName("dark")).toBe("theme-dark");
  });
});

describe("parsePalette", () => {
  it("keeps a palette of the same scheme", () => {
    expect(parsePalette("light", "solarized")).toBe("solarized");
    expect(parsePalette("dark", "gruvbox-hard")).toBe("gruvbox-hard");
    expect(parsePalette("light", "ink")).toBe("ink");
  });

  it("refuses a palette of the other scheme", () => {
    // A light palette on the dark scheme would put dark text on a dark
    // background: Ink is the safe answer.
    expect(parsePalette("dark", "solarized")).toBe(DEFAULT_PALETTE);
    expect(parsePalette("light", "gruvbox-soft")).toBe(DEFAULT_PALETTE);
  });

  it("falls back to Ink when the value is unknown", () => {
    for (const value of ["Gruvbox", "", "nord", 1, null, undefined]) {
      expect(parsePalette("light", value)).toBe(DEFAULT_PALETTE);
      expect(parsePalette("dark", value)).toBe(DEFAULT_PALETTE);
    }
  });
});
