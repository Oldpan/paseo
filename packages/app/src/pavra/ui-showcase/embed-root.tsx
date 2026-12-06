import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { PortalProvider } from "@gorhom/portal";
import { LucideProvider } from "lucide-react-native";
import type { ReactNode } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { StyleSheet } from "react-native-unistyles";
import { FloatingPanelPortalHost } from "@/components/ui/floating-panel-portal";
import { ToastProvider } from "@/contexts/toast-context";
import { KeyboardShiftProvider } from "@/keyboard/shift";
import { ICON_STROKE_WIDTH } from "@/styles/theme";
import { WindowLayoutProvider } from "@/window-layout";
import { UiShowcaseCanvas } from "./canvas";
import type { UiShowcaseEmbedConfig } from "./embed-mode";
import { ForcedShowcaseAppearance } from "./forced-appearance";

function EmbedOverlayProviders({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <PortalProvider>
        <BottomSheetModalProvider>
          {children}
          <FloatingPanelPortalHost />
        </BottomSheetModalProvider>
      </PortalProvider>
    </ToastProvider>
  );
}

function EmbedShellProviders({ children }: { children: ReactNode }) {
  return (
    <WindowLayoutProvider>
      <KeyboardProvider>
        <KeyboardShiftProvider>
          <EmbedOverlayProviders>{children}</EmbedOverlayProviders>
        </KeyboardShiftProvider>
      </KeyboardProvider>
    </WindowLayoutProvider>
  );
}

/**
 * Lightweight root tree used only inside `/ui-showcase?embed=1&theme=light|dark`
 * iframes so each column runs an isolated Light or Dark Unistyles + PavraTheme
 * runtime without opening daemon WebSockets or mutating saved settings.
 */
export function UiShowcaseEmbedRoot({ config }: { config: UiShowcaseEmbedConfig }) {
  return (
    <GestureHandlerRootView style={styles.fill}>
      <LucideProvider strokeWidth={ICON_STROKE_WIDTH}>
        <EmbedShellProviders>
          <ForcedShowcaseAppearance theme={config.theme}>
            <View style={styles.surfaceFill}>
              <UiShowcaseCanvas
                themeName={config.theme}
                initialModuleId={config.moduleId}
                initialOnlyRecent={config.onlyRecent}
                embedded
              />
            </View>
          </ForcedShowcaseAppearance>
        </EmbedShellProviders>
      </LucideProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create((theme) => ({
  fill: {
    flex: 1,
  },
  surfaceFill: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
}));
