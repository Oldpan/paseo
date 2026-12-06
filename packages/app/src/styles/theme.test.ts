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

  it("derives sidebar interaction surfaces from the surface scale", () => {
    expect(darkPureBlackTheme.colors.surfaceSidebar).toBe("#000000");
    expect(darkPureBlackTheme.colors.surfaceSidebarHover).toBe(darkPureBlackTheme.colors.surface1);
    expect(darkPureBlackTheme.colors.surfaceSidebarSelected).toBe(
      darkPureBlackTheme.colors.surface2,
    );
  });

  it("keeps ANSI black output readable on its zero-luminance terminal background", () => {
    expect(darkPureBlackTheme.colors.terminal.black).toBe("#595959");
    expect(darkPureBlackTheme.colors.terminal.brightBlack).toBe("#8a8a8a");
  });
});

describe("Sidebar interaction surfaces", () => {
  it("keeps Light hover and selection darker than the sidebar surface", () => {
    expect(lightTheme.colors.surfaceSidebarHover).toBe(lightTheme.colors.surface3);
    expect(lightTheme.colors.surfaceSidebarSelected).toBe(lightTheme.colors.surface4);
    expect(lightTheme.colors.surfaceSidebarSelected).not.toBe(lightTheme.colors.surfaceSidebar);
  });

  it("derives Dark hover and selection from the first two raised surfaces", () => {
    expect(darkTheme.colors.surfaceSidebarHover).toBe(darkTheme.colors.surface1);
    expect(darkTheme.colors.surfaceSidebarSelected).toBe(darkTheme.colors.surface2);
  });
});

describe("Built-in light theme", () => {
  it("preserves its authored aliases and terminal contrast through the semantic builder", () => {
    expect(lightTheme.colors).toMatchObject({
      primary: "#18181b",
      primaryForeground: "#fafafa",
      destructiveForeground: "#ffffff",
      successForeground: "#ffffff",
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
