import { isWeb } from "@/constants/platform";
// Migrated from Bigbang apps/app/src/theme.ts. Keep presentation changes reviewable against that source.
import { type TextStyle, type ViewStyle } from "react-native";

export type ThemeName = "light" | "dark";

/** Token values copied from archive/web/src/index.css :root / .dark. Do not edit the archived CSS file. */
export interface Palette {
  surfacePrimary: string;
  surfaceSecondary: string;
  surfaceTertiary: string;
  surfaceElevated: string;
  surfaceHover: string;
  surfaceActive: string;
  card: string;
  chatSurface: string;
  brandAccent: string;
  brandAccentHover: string;
  brandAccentBright: string;
  brandAccentSoft: string;
  brandAccentMuted: string;
  sidebarSurface: string;
  sidebarSelected: string;
  sidebarSelectedHover: string;
  sidebarItemHover: string;
  msgBubble: string;
  msgBubbleHighlight: string;
  retroBorder: string;
  retroBorderLight: string;
  bubbleShadow: string;
  retroShadowHeavy: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textSubtle: string;
  badgeBlue: string;
  badgeGreen: string;
  badgeRed: string;
  badgeAmber: string;
  badgePink: string;
  onAccent: string;
  onPink: string;
  userBubbleInk: string;
  pillSurface: string;
  pillSurfaceStrong: string;
  pillBorder: string;
  pillText: string;
  dividerLine: string;
  success: string;
  destructive: string;
  warning: string;
  info: string;
  liveTool: string;
  black: string;
  codeSurface: string;
  codeBackground: string;
  codeForeground: string;
  link: string;
  linkHover: string;
  tableHeader: string;
  curatorHeader: string;
}

export const light: Palette = {
  surfacePrimary: "#FFFFFF",
  surfaceSecondary: "#F6F6F8",
  surfaceTertiary: "#EEEEF2",
  surfaceElevated: "#FFFFFF",
  surfaceHover: "#EFEFF3",
  surfaceActive: "#E6E6EC",
  card: "#FFFFFF",
  chatSurface: "#FFFFFF",
  brandAccent: "#8B46FF",
  brandAccentHover: "#7A35EE",
  brandAccentBright: "#9E63FF",
  brandAccentSoft: "rgba(139, 70, 255, 0.12)",
  brandAccentMuted: "#EFE7FF",
  sidebarSurface: "#F6F6F8",
  sidebarSelected: "#EAEAEF",
  sidebarSelectedHover: "#E2E2E8",
  sidebarItemHover: "#EFEFF3",
  msgBubble: "#F3F3F6",
  msgBubbleHighlight: "#8B46FF",
  retroBorder: "rgba(24, 24, 27, 0.10)",
  retroBorderLight: "rgba(24, 24, 27, 0.07)",
  bubbleShadow: "rgba(24, 24, 27, 0.06)",
  retroShadowHeavy: "rgba(24, 24, 27, 0.12)",
  textPrimary: "#18181B",
  textSecondary: "#3F3F46",
  textMuted: "#71717A",
  textSubtle: "#A1A1AA",
  badgeBlue: "#d8efff",
  badgeGreen: "#d8f8c8",
  badgeRed: "#ffe4e4",
  badgeAmber: "#fff0d0",
  badgePink: "#8B46FF",
  onAccent: "#FFFFFF",
  onPink: "#FFFFFF",
  userBubbleInk: "#FFFFFF",
  pillSurface: "rgba(255, 255, 255, 0.65)",
  pillSurfaceStrong: "rgba(255, 255, 255, 0.82)",
  pillBorder: "rgba(24, 24, 27, 0.07)",
  pillText: "rgba(63, 63, 70, 0.85)",
  dividerLine: "rgba(24, 24, 27, 0.07)",
  success: "#009d1e",
  destructive: "#e7000b",
  warning: "#d48e00",
  info: "#2784d5",
  liveTool: "#7C3AED",
  black: "#000000",
  codeSurface: "#F6F6F8",
  codeBackground: "#18181A",
  codeForeground: "#F4F4F6",
  link: "#7C3AED",
  linkHover: "#6D28D9",
  tableHeader: "#F6F6F8",
  curatorHeader: "#EFE7FF",
};

export const dark: Palette = {
  surfacePrimary: "#18181A",
  surfaceSecondary: "#131315",
  surfaceTertiary: "#0F0F11",
  surfaceElevated: "#222225",
  surfaceHover: "#2A2A2E",
  surfaceActive: "#252529",
  card: "#1E1E21",
  chatSurface: "#18181A",
  brandAccent: "#9559D7",
  brandAccentHover: "#8447C9",
  brandAccentBright: "#A974E8",
  brandAccentSoft: "rgba(149, 89, 215, 0.18)",
  brandAccentMuted: "#2B1F3D",
  sidebarSurface: "#131315",
  sidebarSelected: "#232327",
  sidebarSelectedHover: "#2A2A2E",
  sidebarItemHover: "#1C1C1F",
  msgBubble: "#1F1F21",
  msgBubbleHighlight: "#9559D7",
  retroBorder: "rgba(255, 255, 255, 0.10)",
  retroBorderLight: "rgba(255, 255, 255, 0.07)",
  bubbleShadow: "rgba(0, 0, 0, 0.35)",
  retroShadowHeavy: "rgba(0, 0, 0, 0.55)",
  textPrimary: "#F4F4F6",
  textSecondary: "#A1A1AA",
  textMuted: "#71717A",
  textSubtle: "#52525B",
  badgeBlue: "#1e3a5f",
  badgeGreen: "#1c3b2b",
  badgeRed: "#4a1f24",
  badgeAmber: "#473616",
  badgePink: "#9559D7",
  onAccent: "#FFFFFF",
  onPink: "#FFFFFF",
  userBubbleInk: "#FFFFFF",
  pillSurface: "rgba(34, 34, 37, 0.72)",
  pillSurfaceStrong: "rgba(42, 42, 46, 0.85)",
  pillBorder: "rgba(255, 255, 255, 0.07)",
  pillText: "rgba(244, 244, 246, 0.85)",
  dividerLine: "rgba(255, 255, 255, 0.07)",
  success: "#4ade80",
  destructive: "#f87171",
  warning: "#fbbf24",
  info: "#A974E8",
  liveTool: "#C084FC",
  black: "#000000",
  codeSurface: "#121214",
  codeBackground: "#0E0E10",
  codeForeground: "#F4F4F6",
  link: "#B485F2",
  linkHover: "#C8A2FA",
  tableHeader: "#222225",
  curatorHeader: "#2B1F3D",
};

export const palettes = { light, dark } as const;
/** CSS stack is web-only. Native Text uses the platform system font. */
export const fontFamily = isWeb
  ? '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  : undefined;
export const compactBreakpoint = 1280;
export const phoneHeaderBreakpoint = 768;

export function offsetShadow(color: string, x: number, y: number): ViewStyle {
  if (isWeb) {
    return { boxShadow: `${x}px ${y}px 0 0 ${color}` } as ViewStyle;
  }
  return {
    shadowColor: "#000000",
    shadowOffset: { width: x, height: y },
    shadowOpacity: 0.45,
    shadowRadius: 0,
    elevation: Math.max(1, Math.round(Math.max(x, y))),
  };
}

export function ctrlShadow(_theme: Palette, _name: ThemeName): ViewStyle {
  return {};
}

export function bubbleShadow(_theme: Palette, _name: ThemeName): ViewStyle {
  return {};
}

export function cardShadow(theme: Palette): ViewStyle {
  if (isWeb) {
    return { boxShadow: "0 10px 28px -4px " + theme.retroShadowHeavy } as ViewStyle;
  }
  return {
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
    elevation: 4,
  };
}

export function text(color: string, size: number, extra?: TextStyle): TextStyle {
  const lineHeight = size === 24 ? 32 : size === 16 ? 24 : size === 14 ? 21 : undefined;
  return {
    color,
    fontSize: size,
    ...(lineHeight ? { lineHeight } : null),
    ...(fontFamily ? { fontFamily } : null),
    ...extra,
  };
}

/** Map palette onto the old-web CSS variable names so RN-web CSS (scrollbars, placeholders) tracks theme. */
export function cssVariables(palette: Palette, name: ThemeName = "dark"): Record<string, string> {
  return {
    "--background": name === "light" ? palette.surfacePrimary : palette.chatSurface,
    "--foreground": palette.textPrimary,
    "--card": palette.card,
    "--card-foreground": palette.textPrimary,
    "--popover": palette.card,
    "--popover-foreground": palette.textPrimary,
    "--primary": palette.textSecondary,
    "--primary-foreground": palette.onAccent,
    "--secondary": palette.surfaceElevated,
    "--secondary-foreground": palette.textPrimary,
    "--muted": palette.surfaceElevated,
    "--muted-foreground": palette.textMuted,
    "--accent": palette.surfaceElevated,
    "--accent-foreground": palette.textPrimary,
    "--destructive": palette.destructive,
    "--success": palette.success,
    "--warning": palette.warning,
    "--info": palette.info,
    "--border": palette.retroBorderLight,
    "--input": palette.retroBorderLight,
    "--ring": name === "light" ? "#71717b" : palette.brandAccent,
    "--bubble-shadow": palette.bubbleShadow,
    "--retro-shadow": name === "light" ? "rgba(0, 0, 0, 0.12)" : "rgba(0, 0, 0, 0.45)",
    "--retro-shadow-heavy": palette.retroShadowHeavy,
    "--sidebar-selected-hover": palette.sidebarSelectedHover,
    "--radius": "0.5rem",
    "--code-background": palette.codeBackground,
    "--code-foreground": palette.codeForeground,
    "--surface-primary": palette.surfacePrimary,
    "--surface-secondary": palette.surfaceSecondary,
    "--surface-tertiary": palette.surfaceTertiary,
    "--surface-elevated": palette.surfaceElevated,
    "--surface-hover": palette.surfaceHover,
    "--surface-active": palette.surfaceActive,
    "--chat-surface": palette.chatSurface,
    "--brand-accent": palette.brandAccent,
    "--brand-accent-hover": palette.brandAccentHover,
    "--brand-accent-bright": palette.brandAccentBright,
    "--brand-accent-soft": palette.brandAccentSoft,
    "--brand-accent-muted": palette.brandAccentMuted,
    "--sidebar-surface": palette.sidebarSurface,
    "--sidebar-selected": palette.sidebarSelected,
    "--sidebar-item-hover": palette.sidebarItemHover,
    "--msg-bubble": palette.msgBubble,
    "--msg-bubble-highlight": palette.msgBubbleHighlight,
    "--retro-border": palette.retroBorder,
    "--retro-border-light": palette.retroBorderLight,
    "--text-primary": palette.textPrimary,
    "--text-secondary": palette.textSecondary,
    "--text-muted": palette.textMuted,
    "--text-subtle": palette.textSubtle,
    "--code-surface": palette.codeSurface,
    "--badge-blue": palette.badgeBlue,
    "--badge-green": palette.badgeGreen,
    "--badge-red": palette.badgeRed,
    "--badge-amber": palette.badgeAmber,
    "--badge-pink": palette.badgePink,
    "--on-accent": palette.onAccent,
    "--on-pink": palette.onPink,
    "--link": palette.link,
    "--link-hover": palette.linkHover,
    "--pill-surface": palette.pillSurface,
    "--pill-surface-strong": palette.pillSurfaceStrong,
    "--pill-border": palette.pillBorder,
    "--pill-text": palette.pillText,
    "--divider-line": palette.dividerLine,
    "--scroll-fade-from": palette.surfacePrimary,
  };
}

/** RN-web Pressable role=button maps to <button>; UA buttonface can paint white. CSS uses this flag. */
export function selectedFillProps(selected: boolean): {
  dataSet?: { selectedFill: "accent" | "idle" };
} {
  if (!isWeb) return {};
  return { dataSet: { selectedFill: selected ? "accent" : "idle" } };
}

export function goldFillProps(): { dataSet?: { goldFill: "true" } } {
  if (!isWeb) return {};
  return { dataSet: { goldFill: "true" } };
}

export const webTransition = (value: string) => (isWeb ? { transition: value } : null);

/** Old-web Sidebar AgentStatusDot Tailwind fills. */
export function runStatusColor(status: string, theme: Palette): string {
  if (
    status === "active" ||
    status === "submitted" ||
    status === "streaming" ||
    status === "cancelling"
  )
    return "#facc15";
  if (status === "queued") return "#60a5fa";
  if (status === "recovering") return "#38bdf8";
  if (status === "awaiting_approval") return "#f59e0b";
  if (status === "failed" || status === "error") return theme.destructive;
  if (status === "unavailable") return "#a8a29e";
  return theme.success;
}

/** Old-web GlobalTasksPanel status chips. */
export function taskChipColors(status: string, darkMode: boolean): { bg: string; fg: string } {
  if (status === "todo")
    return darkMode ? { bg: "#3a352d", fg: "#cfc7b2" } : { bg: "#e8e4d8", fg: "#3f3f46" };
  if (status === "in_progress")
    return darkMode ? { bg: "#2c4a5e", fg: "#cfe3f5" } : { bg: "#b8d4ee", fg: "#1d5c8a" };
  if (status === "in_review")
    return darkMode ? { bg: "#6e5c2c", fg: "#f5d76e" } : { bg: "#f5d76e", fg: "#8a6410" };
  return darkMode ? { bg: "#3a5c42", fg: "#b9e6c2" } : { bg: "#9ed0a2", fg: "#1d5c2a" };
}
