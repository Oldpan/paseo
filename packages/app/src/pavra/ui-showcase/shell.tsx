import { useRouter } from "expo-router";
import { ArrowLeft, Sparkles } from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StyleSheet, UnistylesRuntime } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import { IS_PAVRA } from "@/pavra/build";
import type { ThemeName } from "@/pavra/ui/theme";
import { PavraTheme } from "@/pavra/ui/ThemeProvider";
import { UiShowcaseCanvas } from "./canvas";
import { RECENT_UI_CHANGE_MODULES } from "./registry";

const THEME_OPTIONS: SegmentedControlOption<ThemeName>[] = [
  { value: "light", label: "浅色 Light" },
  { value: "dark", label: "深色 Dark" },
];

/**
 * Native fallback for `/ui-showcase`: toggles the active theme live between
 * Light and Dark and restores the previous theme on unmount.
 */
export function UiShowcaseScreen() {
  const router = useRouter();
  const [previewTheme, setPreviewTheme] = useState<ThemeName>("light");
  const [onlyRecent, setOnlyRecent] = useState(false);

  useEffect(() => {
    const previousTheme = UnistylesRuntime.themeName;
    const previousAdaptive = UnistylesRuntime.hasAdaptiveThemes;
    UnistylesRuntime.setAdaptiveThemes(false);
    UnistylesRuntime.setTheme(previewTheme);
    return () => {
      if (previousAdaptive) {
        UnistylesRuntime.setAdaptiveThemes(true);
      } else if (previousTheme) {
        UnistylesRuntime.setTheme(previousTheme);
      }
    };
  }, [previewTheme]);

  const handleBack = useCallback(() => {
    router.replace(IS_PAVRA ? "/pavra" : "/open-project");
  }, [router]);

  const toggleOnlyRecent = useCallback(() => setOnlyRecent((v) => !v), []);

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Button variant="ghost" size="sm" leftIcon={ArrowLeft} onPress={handleBack}>
          返回
        </Button>
        <Text style={styles.title}>UI 双主题巡检台</Text>
        <Button
          variant={onlyRecent ? "default" : "outline"}
          size="sm"
          leftIcon={Sparkles}
          onPress={toggleOnlyRecent}
        >
          {`最近变动 (${RECENT_UI_CHANGE_MODULES.length})`}
        </Button>
      </View>
      <View style={styles.switcherRow}>
        <SegmentedControl
          fill
          size="sm"
          options={THEME_OPTIONS}
          value={previewTheme}
          onValueChange={setPreviewTheme}
        />
      </View>
      <PavraTheme name={previewTheme}>
        <UiShowcaseCanvas themeName={previewTheme} initialOnlyRecent={onlyRecent} />
      </PavraTheme>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceSidebar,
  },
  title: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.foreground,
  },
  switcherRow: {
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
  },
}));
