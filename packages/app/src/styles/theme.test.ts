import { describe, expect, it } from "vitest";
import { bubbleShadow, cardShadow, ctrlShadow, palettes as pavraPalettes } from "@/pavra/ui/theme";
import {
  pavraDarkTheme,
  pavraLightTheme,
  darkPureBlackTheme,
  darkTheme,
  FONT_SIZE,
  getNextThemePreference,
  lightTheme,
  paseoDarkTheme,
  paseoLightTheme,
  resolveBuildThemePreference,
  THEME_OPTIONS,
} from "./theme";

describe("Typography scale", () => {
  it("names 14px as the default interface tier", () => {
    expect(FONT_SIZE).toEqual({
      code: 12,
      content: 15,
      sm: 12,
      base: 14,
      lg: 16,
      xl: 18,
      "2xl": 20,
      "3xl": 22,
      "4xl": 26,
    });
  });
});

describe("Theme catalog", () => {
  it("owns the picker and shortcut order", () => {
    expect(THEME_OPTIONS.map((option) => option.name)).toEqual([
      "light",
      "dark",
      "auto",
      "zinc",
      "midnight",
      "claude",
      "ghostty",
      "pureBlack",
    ]);
    expect(getNextThemePreference("dark")).toBe("auto");
    expect(getNextThemePreference("pureBlack")).toBe("light");
  });
});

describe("Pure black theme", () => {
  it("uses a pure black application and terminal background", () => {
    expect(darkPureBlackTheme.colors.surface0).toBe("#000000");
    expect(darkPureBlackTheme.colors.background).toBe("#000000");
    expect(darkPureBlackTheme.colors.terminal.background).toBe("#000000");
  });

  it("uses Paseo's muted green accent", () => {
    expect(darkPureBlackTheme.colors.accent).toBe("#20744A");
    expect(darkPureBlackTheme.colors.accentBright).toBe("#7ccba0");
  });

  it("steps its sidebar and page hover/selection off black and lifts surface3/surface4", () => {
    expect(darkPureBlackTheme.colors.surface1).toBe("#0a0a0a");
    expect(darkPureBlackTheme.colors.surface3).toBe("#303030");
    expect(darkPureBlackTheme.colors.surface4).toBe("#454545");
    expect(darkPureBlackTheme.colors.surfaceHover).toBe("#111111");
    expect(darkPureBlackTheme.colors.surfaceSelected).toBe("#1d1d1d");
    expect(darkPureBlackTheme.colors.surfaceSidebar).toBe("#000000");
    expect(darkPureBlackTheme.colors.surfaceSidebarHover).toBe("#111111");
    expect(darkPureBlackTheme.colors.surfaceSidebarSelected).toBe("#1d1d1d");
  });

  it("keeps ANSI black output readable on its zero-luminance terminal background", () => {
    expect(darkPureBlackTheme.colors.terminal.black).toBe("#595959");
    expect(darkPureBlackTheme.colors.terminal.brightBlack).toBe("#8a8a8a");
  });
});

// Hover and selected are derived from the sidebar color. The values the default themes had when
// they were picked by eye are the reference: derivation lands within a few RGB units of them.
describe("Sidebar interaction surfaces", () => {
  function expectWithin(actual: string, expected: string, units: number) {
    const channels = (hex: string) =>
      [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
    const expectedChannels = channels(expected);
    channels(actual).forEach((channel, index) => {
      expect(Math.abs(channel - expectedChannels[index])).toBeLessThanOrEqual(units);
    });
  }

  it("keeps Light hover and selection where they were", () => {
    expectWithin(lightTheme.colors.surfaceSidebarHover, "#e4e4e7", 3);
    expectWithin(lightTheme.colors.surfaceSidebarSelected, "#d4d4d8", 3);
  });

  it("keeps Dark hover and selection where they were", () => {
    expectWithin(darkTheme.colors.surfaceSidebarHover, "#1e2120", 2);
    expectWithin(darkTheme.colors.surfaceSidebarSelected, "#272a29", 2);
  });

  it("derives Light and Dark page hover and selection states", () => {
    expectWithin(lightTheme.colors.surfaceHover, "#f3f3f4", 2);
    expectWithin(lightTheme.colors.surfaceSelected, "#e9e9eb", 2);
    expectWithin(darkTheme.colors.surfaceHover, "#222423", 1);
    expectWithin(darkTheme.colors.surfaceSelected, "#2b2d2c", 1);
  });
});

describe("Built-in light theme", () => {
  it("preserves its authored aliases and terminal contrast through the semantic builder", () => {
    expect(lightTheme.colors).toMatchObject({
      primary: "#18181b",
      primaryForeground: "#fafafa",
      destructiveForeground: "#ffffff",
      terminal: {
        black: "#1a1a1e",
        brightBlack: "#3f3f46",
      },
    });
  });
});

describe("Theme chrome", () => {
  it("keeps Paseo's own look by default", () => {
    for (const theme of [paseoDarkTheme, paseoLightTheme, darkPureBlackTheme]) {
      expect(theme.chrome).toMatchObject({
        controlBorderWidth: 0,
        controlShadow: {},
        bubbleShadow: {},
        userBubble: {
          background: theme.colors.surface3,
          foreground: theme.colors.foreground,
          borderWidth: 0,
        },
        headerRule: { width: 1, color: theme.colors.border },
        pillRadius: 16,
        activeTab: { background: theme.colors.surface2, foreground: theme.colors.foreground },
        liveTool: theme.colors.foreground,
      });
    }
  });

  it("draws the Pavra themes from the Pavra Muse-aligned palette", () => {
    expect(pavraDarkTheme.colors).toMatchObject({
      surface0: "#18181A",
      foreground: "#F4F4F6",
      accent: "#9559D7",
      accentForeground: "#FFFFFF",
    });
    expect(pavraDarkTheme.chrome).toMatchObject({
      controlBorderWidth: 1,
      controlShadow: {},
      bubbleShadow: {},
      userBubble: { background: "#9559D7", foreground: "#FFFFFF", borderWidth: 0 },
      headerRule: { width: 1, color: "rgba(255, 255, 255, 0.07)" },
      activeTab: { background: "#9559D7", foreground: "#FFFFFF" },
    });
    expect(pavraLightTheme.colors).toMatchObject({
      surface0: "#FFFFFF",
      accent: "#8B46FF",
      accentBright: "#7C3AED",
    });
    expect(pavraLightTheme.chrome).toMatchObject({
      controlBorderWidth: 1,
      controlShadow: {},
      bubbleShadow: {},
      userBubble: { background: "#8B46FF", foreground: "#FFFFFF", borderWidth: 0 },
      headerRule: { width: 1, color: "rgba(24, 24, 27, 0.07)" },
      activeTab: { background: "#8B46FF", foreground: "#FFFFFF" },
    });
  });

  it("eliminates hard control/bubble offset shadows and uses diffuse card elevation in Pavra UI", () => {
    expect(ctrlShadow(pavraPalettes.light, "light")).toEqual({});
    expect(ctrlShadow(pavraPalettes.dark, "dark")).toEqual({});
    expect(bubbleShadow(pavraPalettes.light, "light")).toEqual({});
    expect(bubbleShadow(pavraPalettes.dark, "dark")).toEqual({});

    const lightCard = cardShadow(pavraPalettes.light);
    expect(
      lightCard.boxShadow === `0 10px 28px -4px ${pavraPalettes.light.retroShadowHeavy}` ||
        lightCard.shadowRadius === 16,
    ).toBe(true);

    expect(pavraPalettes.light).toMatchObject({
      surfacePrimary: "#FFFFFF",
      sidebarSurface: "#F6F6F8",
      msgBubble: "#F3F3F6",
      msgBubbleHighlight: "#8B46FF",
      userBubbleInk: "#FFFFFF",
      brandAccent: "#8B46FF",
      badgePink: "#8B46FF",
      onAccent: "#FFFFFF",
      onPink: "#FFFFFF",
    });
    expect(pavraPalettes.dark).toMatchObject({
      surfacePrimary: "#18181A",
      sidebarSurface: "#131315",
      msgBubble: "#1F1F21",
      msgBubbleHighlight: "#9559D7",
      userBubbleInk: "#FFFFFF",
      brandAccent: "#9559D7",
      badgePink: "#9559D7",
      onAccent: "#FFFFFF",
      onPink: "#FFFFFF",
    });
  });
});

describe("resolveBuildThemePreference", () => {
  it("keeps every preference in the Paseo build", () => {
    expect(resolveBuildThemePreference("zinc", false)).toBe("zinc");
    expect(resolveBuildThemePreference("plugin", false)).toBe("plugin");
  });

  it("follows the system for a variant or plugin theme the Pavra build does not offer", () => {
    expect(resolveBuildThemePreference("light", true)).toBe("light");
    expect(resolveBuildThemePreference("dark", true)).toBe("dark");
    expect(resolveBuildThemePreference("auto", true)).toBe("auto");
    expect(resolveBuildThemePreference("midnight", true)).toBe("auto");
    expect(resolveBuildThemePreference("plugin", true)).toBe("auto");
  });
});
