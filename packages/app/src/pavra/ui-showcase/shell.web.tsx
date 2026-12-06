import { useRouter } from "expo-router";
import {
  ArrowLeft,
  Columns2,
  Link2,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Smartphone,
  Sparkles,
  Sun,
} from "lucide-react-native";
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { PressHighlight } from "@/components/ui/press-highlight";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import { StatusBadge } from "@/components/ui/status-badge";
import { IS_PAVRA } from "@/pavra/build";
import type { ThemeName } from "@/pavra/ui/theme";
import type { Theme } from "@/styles/theme";
import {
  UI_SHOWCASE_MESSAGE_SOURCE,
  UI_SHOWCASE_PATH,
  type UiShowcaseEmbedToParentMessage,
  type UiShowcaseParentToEmbedMessage,
} from "./embed-mode";
import {
  RECENT_UI_CHANGE_MODULES,
  SHOWCASE_GROUPS,
  SHOWCASE_MODULES,
  type ShowcaseModuleId,
  type ShowcaseModuleMeta,
} from "./registry";

type ViewMode = "split" | "light" | "dark";
type ScopeMode = "all" | "single";
type WidthMode = "fluid" | "compact";

const ThemedSun = withUnistyles(Sun);
const ThemedMoon = withUnistyles(Moon);
const ThemedSparkles = withUnistyles(Sparkles);
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const accentIcon = (theme: Theme) => ({ color: theme.colors.accent });

const VIEW_OPTIONS: SegmentedControlOption<ViewMode>[] = [
  { value: "split", label: "黑白并排" },
  { value: "light", label: "仅浅色" },
  { value: "dark", label: "仅深色" },
];

const SCOPE_OPTIONS: SegmentedControlOption<ScopeMode>[] = [
  { value: "all", label: "连续浏览" },
  { value: "single", label: "单模块聚焦" },
];

const LIGHT_IFRAME_SRC = `${UI_SHOWCASE_PATH}?embed=1&theme=light`;
const DARK_IFRAME_SRC = `${UI_SHOWCASE_PATH}?embed=1&theme=dark`;

const IFRAME_STYLE_LIGHT_FLUID: CSSProperties = {
  width: "100%",
  height: "100%",
  border: "none",
  display: "block",
  backgroundColor: "#FFFFFF",
};
const IFRAME_STYLE_LIGHT_COMPACT: CSSProperties = {
  width: 420,
  height: "100%",
  border: "none",
  display: "block",
  backgroundColor: "#FFFFFF",
  boxShadow: "0 0 0 1px rgba(24,24,27,0.12)",
};
const IFRAME_STYLE_DARK_FLUID: CSSProperties = {
  width: "100%",
  height: "100%",
  border: "none",
  display: "block",
  backgroundColor: "#18181A",
};
const IFRAME_STYLE_DARK_COMPACT: CSSProperties = {
  width: 420,
  height: "100%",
  border: "none",
  display: "block",
  backgroundColor: "#18181A",
  boxShadow: "0 0 0 1px rgba(255,255,255,0.12)",
};

function resolveIframeStyle(theme: ThemeName, widthMode: WidthMode): CSSProperties {
  if (theme === "light") {
    return widthMode === "compact" ? IFRAME_STYLE_LIGHT_COMPACT : IFRAME_STYLE_LIGHT_FLUID;
  }
  return widthMode === "compact" ? IFRAME_STYLE_DARK_COMPACT : IFRAME_STYLE_DARK_FLUID;
}

function RecentChangeNavRow({
  mod,
  active,
  onSelect,
}: {
  mod: ShowcaseModuleMeta;
  active: boolean;
  onSelect: (id: ShowcaseModuleId) => void;
}) {
  const handlePress = useCallback(() => onSelect(mod.id), [mod.id, onSelect]);
  const rowStyle = useMemo(() => [styles.recentLink, active && styles.recentLinkActive], [active]);
  return (
    <PressHighlight onPress={handlePress} style={rowStyle} highlightStyle={styles.navItemHighlight}>
      <Text style={styles.recentLinkTitle} numberOfLines={1}>
        {mod.title}
      </Text>
      <Text style={styles.recentLinkMeta} numberOfLines={1}>
        {mod.recentChange?.tag}
      </Text>
    </PressHighlight>
  );
}

function ModuleNavRow({
  mod,
  index,
  active,
  onSelect,
}: {
  mod: ShowcaseModuleMeta;
  index: number;
  active: boolean;
  onSelect: (id: ShowcaseModuleId) => void;
}) {
  const handlePress = useCallback(() => onSelect(mod.id), [mod.id, onSelect]);
  const rowStyle = useMemo(() => [styles.navItem, active && styles.navItemActive], [active]);
  const labelStyle = useMemo(() => [styles.navLabel, active && styles.navLabelActive], [active]);
  return (
    <PressHighlight onPress={handlePress} style={rowStyle} highlightStyle={styles.navItemHighlight}>
      <Text style={styles.navIndex}>{String(index + 1).padStart(2, "0")}</Text>
      <Text style={labelStyle} numberOfLines={1}>
        {mod.title}
      </Text>
      {mod.recentChange ? <View style={styles.recentDot} /> : null}
    </PressHighlight>
  );
}

function ShowcaseSidebar({
  activeModuleId,
  onSelectModule,
}: {
  activeModuleId: ShowcaseModuleId;
  onSelectModule: (id: ShowcaseModuleId) => void;
}) {
  return (
    <ScrollView style={styles.sidebar} contentContainerStyle={styles.sidebarContent}>
      <View style={styles.recentSummaryCard}>
        <View style={styles.recentSummaryHeader}>
          <ThemedSparkles size={13} uniProps={accentIcon} />
          <Text style={styles.recentSummaryTitle}>最近 UI 变动（点击直达）</Text>
        </View>
        {RECENT_UI_CHANGE_MODULES.map((mod) => (
          <RecentChangeNavRow
            key={mod.id}
            mod={mod}
            active={activeModuleId === mod.id}
            onSelect={onSelectModule}
          />
        ))}
      </View>

      {SHOWCASE_GROUPS.map((group) => {
        const mods = SHOWCASE_MODULES.filter((m) => m.group === group.id);
        return (
          <View key={group.id} style={styles.navGroup}>
            <Text style={styles.navGroupTitle}>{group.title}</Text>
            {mods.map((mod, idx) => (
              <ModuleNavRow
                key={mod.id}
                mod={mod}
                index={idx}
                active={activeModuleId === mod.id}
                onSelect={onSelectModule}
              />
            ))}
          </View>
        );
      })}
    </ScrollView>
  );
}

function ThemePaneColumn({
  theme,
  splitBorder,
  widthMode,
  iframeRef,
}: {
  theme: ThemeName;
  splitBorder: boolean;
  widthMode: WidthMode;
  iframeRef: React.RefObject<HTMLIFrameElement | null>;
}) {
  const isLight = theme === "light";
  const columnStyle = useMemo(
    () => [styles.paneColumn, splitBorder && styles.paneColumnSplit],
    [splitBorder],
  );
  const hostStyle = useMemo(
    () => [styles.iframeHost, widthMode === "compact" && styles.iframeHostCompact],
    [widthMode],
  );
  const iframeStyle = resolveIframeStyle(theme, widthMode);

  return (
    <View style={columnStyle}>
      <View style={styles.paneHeader}>
        {isLight ? (
          <ThemedSun size={14} uniProps={mutedIcon} />
        ) : (
          <ThemedMoon size={14} uniProps={mutedIcon} />
        )}
        <Text style={styles.paneHeaderTitle}>
          {isLight ? "Light · 浅色主题" : "Dark · 深色主题"}
        </Text>
        <Text style={styles.paneHeaderHint}>
          {isLight ? "Warm Paper / pavraLightTheme" : "Warm Obsidian / pavraDarkTheme"}
        </Text>
      </View>
      <View style={hostStyle}>
        {/* Same-origin self-embed of /ui-showcase to isolate Light and Dark Unistyles runtimes. */}
        {/* oxlint-disable-next-line react/iframe-missing-sandbox */}
        <iframe
          ref={iframeRef}
          title={isLight ? "UI Showcase Light Theme" : "UI Showcase Dark Theme"}
          src={isLight ? LIGHT_IFRAME_SRC : DARK_IFRAME_SRC}
          style={iframeStyle}
        />
      </View>
    </View>
  );
}

export function UiShowcaseScreen() {
  const router = useRouter();
  const [viewMode, setViewMode] = useState<ViewMode>("split");
  const [scopeMode, setScopeMode] = useState<ScopeMode>("all");
  const [onlyRecent, setOnlyRecent] = useState(false);
  const [syncScroll, setSyncScroll] = useState(true);
  const [widthMode, setWidthMode] = useState<WidthMode>("fluid");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeModuleId, setActiveModuleId] = useState<ShowcaseModuleId>("tokens-primitives");

  const lightIframeRef = useRef<HTMLIFrameElement | null>(null);
  const darkIframeRef = useRef<HTMLIFrameElement | null>(null);
  const syncScrollRef = useRef(syncScroll);
  syncScrollRef.current = syncScroll;

  const currentSelectMessage = useMemo<UiShowcaseParentToEmbedMessage>(
    () => ({
      source: UI_SHOWCASE_MESSAGE_SOURCE,
      type: "select-state",
      moduleId: scopeMode === "single" ? activeModuleId : null,
      onlyRecent,
    }),
    [activeModuleId, onlyRecent, scopeMode],
  );
  const currentSelectRef = useRef(currentSelectMessage);
  currentSelectRef.current = currentSelectMessage;

  const postToIframe = useCallback(
    (frame: HTMLIFrameElement | null, msg: UiShowcaseParentToEmbedMessage) => {
      if (!frame?.contentWindow || typeof window === "undefined") return;
      frame.contentWindow.postMessage(msg, window.location.origin);
    },
    [],
  );

  const postToBoth = useCallback(
    (msg: UiShowcaseParentToEmbedMessage) => {
      postToIframe(lightIframeRef.current, msg);
      postToIframe(darkIframeRef.current, msg);
    },
    [postToIframe],
  );

  useEffect(() => {
    postToBoth(currentSelectMessage);
  }, [currentSelectMessage, postToBoth]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleMessage = (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as UiShowcaseEmbedToParentMessage | null;
      if (!data || typeof data !== "object" || data.source !== UI_SHOWCASE_MESSAGE_SOURCE) {
        return;
      }
      if (data.type === "ready") {
        const target = data.theme === "light" ? lightIframeRef.current : darkIframeRef.current;
        postToIframe(target, currentSelectRef.current);
        return;
      }
      if (data.type === "scroll" && syncScrollRef.current) {
        const peer = data.theme === "light" ? darkIframeRef.current : lightIframeRef.current;
        postToIframe(peer, {
          source: UI_SHOWCASE_MESSAGE_SOURCE,
          type: "sync-scroll",
          scrollTop: data.scrollTop,
        });
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [postToIframe]);

  const handleSelectModule = useCallback(
    (moduleId: ShowcaseModuleId) => {
      setActiveModuleId(moduleId);
      if (onlyRecent && !RECENT_UI_CHANGE_MODULES.some((m) => m.id === moduleId)) {
        setOnlyRecent(false);
      }
      if (scopeMode === "all") {
        postToBoth({
          source: UI_SHOWCASE_MESSAGE_SOURCE,
          type: "scroll-to-module",
          moduleId,
        });
      }
    },
    [onlyRecent, postToBoth, scopeMode],
  );

  const handleBack = useCallback(() => {
    router.replace(IS_PAVRA ? "/pavra" : "/open-project");
  }, [router]);

  const toggleSidebar = useCallback(() => setSidebarOpen((v) => !v), []);
  const toggleOnlyRecent = useCallback(() => setOnlyRecent((v) => !v), []);
  const toggleSyncScroll = useCallback(() => setSyncScroll((v) => !v), []);
  const toggleWidthMode = useCallback(
    () => setWidthMode((v) => (v === "fluid" ? "compact" : "fluid")),
    [],
  );

  const showLight = viewMode === "split" || viewMode === "light";
  const showDark = viewMode === "split" || viewMode === "dark";

  return (
    <View style={styles.root} testID="ui-showcase-workbench">
      <View style={styles.topBar}>
        <View style={styles.topBarLeft}>
          <Button variant="ghost" size="sm" leftIcon={ArrowLeft} onPress={handleBack}>
            返回
          </Button>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={sidebarOpen ? PanelLeftClose : PanelLeftOpen}
            onPress={toggleSidebar}
          >
            目录
          </Button>
          <View style={styles.titleBlock}>
            <Text style={styles.pageTitle}>UI 黑白双主题巡检台</Text>
            <StatusBadge
              label={`${SHOWCASE_MODULES.length} 模块 · ${RECENT_UI_CHANGE_MODULES.length} 项最近变动`}
              variant="muted"
              size="xs"
            />
          </View>
        </View>

        <View style={styles.topBarRight}>
          <View style={styles.controlGroup}>
            <SegmentedControl
              size="sm"
              options={VIEW_OPTIONS}
              value={viewMode}
              onValueChange={setViewMode}
            />
          </View>
          <View style={styles.controlGroup}>
            <SegmentedControl
              size="sm"
              options={SCOPE_OPTIONS}
              value={scopeMode}
              onValueChange={setScopeMode}
            />
          </View>
          <Button
            variant={onlyRecent ? "default" : "outline"}
            size="sm"
            leftIcon={Sparkles}
            onPress={toggleOnlyRecent}
          >
            {onlyRecent ? "仅最近变动" : `最近变动 (${RECENT_UI_CHANGE_MODULES.length})`}
          </Button>
          {viewMode === "split" ? (
            <Button
              variant={syncScroll ? "secondary" : "ghost"}
              size="sm"
              leftIcon={Link2}
              onPress={toggleSyncScroll}
            >
              {syncScroll ? "同步滚动：开" : "同步滚动：关"}
            </Button>
          ) : null}
          <Button
            variant={widthMode === "compact" ? "secondary" : "ghost"}
            size="sm"
            leftIcon={widthMode === "compact" ? Smartphone : Columns2}
            onPress={toggleWidthMode}
          >
            {widthMode === "compact" ? "窄列 420px" : "自适应宽屏"}
          </Button>
        </View>
      </View>

      <View style={styles.workspace}>
        {sidebarOpen ? (
          <ShowcaseSidebar activeModuleId={activeModuleId} onSelectModule={handleSelectModule} />
        ) : null}

        <View style={styles.stage}>
          {showLight ? (
            <ThemePaneColumn
              theme="light"
              splitBorder={showDark}
              widthMode={widthMode}
              iframeRef={lightIframeRef}
            />
          ) : null}

          {showDark ? (
            <ThemePaneColumn
              theme="dark"
              splitBorder={false}
              widthMode={widthMode}
              iframeRef={darkIframeRef}
            />
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
  topBar: {
    minHeight: 52,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceSidebar,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  topBarLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
  },
  titleBlock: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    marginLeft: theme.spacing[1],
  },
  pageTitle: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.foreground,
  },
  topBarRight: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[1.5],
  },
  controlGroup: {
    flexShrink: 0,
  },
  workspace: {
    flex: 1,
    minHeight: 0,
    flexDirection: "row",
  },
  sidebar: {
    width: 268,
    flexGrow: 0,
    flexShrink: 0,
    borderRightWidth: theme.borderWidth[1],
    borderRightColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceSidebar,
  },
  sidebarContent: {
    padding: theme.spacing[3],
    gap: theme.spacing[4],
    paddingBottom: theme.spacing[8],
  },
  recentSummaryCard: {
    padding: 10,
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
    gap: theme.spacing[1.5],
  },
  recentSummaryHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
    marginBottom: 2,
  },
  recentSummaryTitle: {
    fontSize: 11,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.accent,
  },
  recentLink: {
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1.5],
    borderRadius: theme.borderRadius.md,
    gap: 2,
  },
  recentLinkActive: {
    backgroundColor: theme.colors.surface2,
  },
  recentLinkTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  recentLinkMeta: {
    fontSize: 11,
    color: theme.colors.foregroundMuted,
  },
  navGroup: {
    gap: 3,
  },
  navGroupTitle: {
    fontSize: 11,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.foregroundMuted,
    paddingHorizontal: theme.spacing[2],
    marginBottom: 4,
  },
  navItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1.5],
    borderRadius: theme.borderRadius.md,
  },
  navItemActive: {
    backgroundColor: theme.colors.surface2,
  },
  navItemHighlight: {
    backgroundColor: theme.colors.interactionHighlight,
  },
  navIndex: {
    fontFamily: theme.fontFamily.mono,
    fontSize: 10,
    color: theme.colors.foregroundMuted,
    width: 16,
  },
  navLabel: {
    flex: 1,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  navLabelActive: {
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.medium,
  },
  recentDot: {
    width: 7,
    height: 7,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.accent,
  },
  stage: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    flexDirection: "row",
  },
  paneColumn: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
  },
  paneColumnSplit: {
    borderRightWidth: theme.borderWidth[1],
    borderRightColor: theme.colors.border,
  },
  paneHeader: {
    height: 36,
    paddingHorizontal: theme.spacing[3],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  paneHeaderTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.foreground,
  },
  paneHeaderHint: {
    fontFamily: theme.fontFamily.mono,
    fontSize: 11,
    color: theme.colors.foregroundMuted,
  },
  iframeHost: {
    flex: 1,
    minHeight: 0,
    backgroundColor: theme.colors.surface2,
  },
  iframeHostCompact: {
    alignItems: "center",
  },
}));
