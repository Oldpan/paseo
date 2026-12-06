import { isWeb } from "@/constants/platform";
import type { ThemeName } from "@/pavra/ui/theme";

export interface UiShowcaseEmbedConfig {
  theme: ThemeName;
  moduleId: string | null;
  onlyRecent: boolean;
}

export const UI_SHOWCASE_PATH = "/ui-showcase";

export const UI_SHOWCASE_MESSAGE_SOURCE = "pavra-ui-showcase";

export type UiShowcaseParentToEmbedMessage =
  | {
      source: typeof UI_SHOWCASE_MESSAGE_SOURCE;
      type: "select-state";
      moduleId: string | null;
      onlyRecent: boolean;
    }
  | {
      source: typeof UI_SHOWCASE_MESSAGE_SOURCE;
      type: "scroll-to-module";
      moduleId: string;
    }
  | {
      source: typeof UI_SHOWCASE_MESSAGE_SOURCE;
      type: "sync-scroll";
      scrollTop: number;
    };

export type UiShowcaseEmbedToParentMessage =
  | {
      source: typeof UI_SHOWCASE_MESSAGE_SOURCE;
      type: "ready";
      theme: ThemeName;
    }
  | {
      source: typeof UI_SHOWCASE_MESSAGE_SOURCE;
      type: "scroll";
      theme: ThemeName;
      scrollTop: number;
    };

/**
 * Returns the embedded dual-theme iframe config when loaded via
 * `/ui-showcase?embed=1&theme=light|dark`, or null in normal app execution.
 */
export function readUiShowcaseEmbedConfig(): UiShowcaseEmbedConfig | null {
  if (!isWeb || typeof window === "undefined") {
    return null;
  }
  const pathname = window.location.pathname.replace(/\/+$/, "");
  if (pathname !== UI_SHOWCASE_PATH) {
    return null;
  }
  const params = new URLSearchParams(window.location.search);
  if (params.get("embed") !== "1") {
    return null;
  }
  const rawTheme = params.get("theme");
  const theme: ThemeName = rawTheme === "dark" ? "dark" : "light";
  const rawModule = params.get("module")?.trim() ?? "";
  const onlyRecent = params.get("recent") === "1";
  return {
    theme,
    moduleId: rawModule.length > 0 ? rawModule : null,
    onlyRecent,
  };
}
