import { useEffect, useState, type ReactNode } from "react";
import { UnistylesRuntime } from "react-native-unistyles";
import { applyAppearance } from "@/appearance/apply";
import { isWeb } from "@/constants/platform";
import { DEFAULT_APP_SETTINGS, resolveContentMaxWidth } from "@/hooks/use-settings";
import { cssVariables, palettes, type ThemeName } from "@/pavra/ui/theme";
import { PavraTheme } from "@/pavra/ui/ThemeProvider";

function applyForcedTheme(theme: ThemeName): void {
  UnistylesRuntime.setAdaptiveThemes(false);
  UnistylesRuntime.setTheme(theme);
  applyAppearance({
    uiFontFamily: DEFAULT_APP_SETTINGS.uiFontFamily,
    monoFontFamily: DEFAULT_APP_SETTINGS.monoFontFamily,
    uiBaseFontSize: DEFAULT_APP_SETTINGS.uiBaseFontSize,
    contentFontSize: DEFAULT_APP_SETTINGS.contentFontSize,
    codeFontSize: DEFAULT_APP_SETTINGS.codeFontSize,
    contentMaxWidth: resolveContentMaxWidth(DEFAULT_APP_SETTINGS),
    syntaxTheme: DEFAULT_APP_SETTINGS.syntaxTheme,
  });

  if (isWeb && typeof document !== "undefined") {
    const palette = palettes[theme];
    const vars = cssVariables(palette, theme);
    const root = document.documentElement;
    for (const [key, value] of Object.entries(vars)) {
      root.style.setProperty(key, value);
    }
    root.style.colorScheme = theme;
    if (document.body) {
      document.body.style.backgroundColor = palette.surfacePrimary;
      document.body.style.color = palette.textPrimary;
    }
  }
}

/**
 * Forces both Unistyles (`light` / `dark`) and `PavraTheme` inside an embedded
 * showcase iframe without touching the user's persisted theme preference.
 */
export function ForcedShowcaseAppearance({
  theme,
  children,
}: {
  theme: ThemeName;
  children: ReactNode;
}) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    applyForcedTheme(theme);
    setReady(true);
  }, [theme]);

  if (!ready) {
    return null;
  }

  return <PavraTheme name={theme}>{children}</PavraTheme>;
}
