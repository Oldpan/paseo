import {
  Component,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  Text,
  View,
} from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { isWeb } from "@/constants/platform";
import type { ThemeName } from "@/pavra/ui/theme";
import {
  UI_SHOWCASE_MESSAGE_SOURCE,
  type UiShowcaseEmbedToParentMessage,
  type UiShowcaseParentToEmbedMessage,
} from "./embed-mode";
import {
  SHOWCASE_GROUPS,
  SHOWCASE_MODULES,
  type ShowcaseModuleId,
  type ShowcaseModuleMeta,
} from "./registry";
import { ShowcaseSectionFrame } from "./section-frame";
import { TokensAndPrimitivesSection } from "./sections-foundation";
import {
  AssistantKnowledgeSection,
  ChatComposerSection,
  ChatStreamSection,
  ChatTasksApprovalsSection,
  GlobalTasksActivitySection,
  InboxSection,
  NavigationRailSidebarSection,
  SavedAndSearchSection,
} from "./sections-pavra";
import {
  CustomProviderUiSection,
  DevicePreviewsSection,
  SettingsCardsFormsSection,
  StudioChromeHomeSection,
  StudioDiffReviewSection,
  StudioMentionsSection,
  StudioQuoteRewindSection,
} from "./sections-studio-settings";

interface BoundaryProps {
  moduleId: string;
  children: ReactNode;
}
interface BoundaryState {
  error: Error | null;
}

class ShowcaseModuleBoundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  override render() {
    if (this.state.error) {
      return (
        <View style={styles.errorBox}>
          <Text style={styles.errorTitle}>模块 {this.props.moduleId} 渲染异常</Text>
          <Text style={styles.errorBody}>{this.state.error.message}</Text>
        </View>
      );
    }
    return this.props.children;
  }
}

function renderModuleContent(moduleId: ShowcaseModuleId, themeName: ThemeName): ReactNode {
  switch (moduleId) {
    case "tokens-primitives":
      return <TokensAndPrimitivesSection themeName={themeName} />;
    case "navigation-rail-sidebar":
      return <NavigationRailSidebarSection />;
    case "chat-stream":
      return <ChatStreamSection />;
    case "chat-composer":
      return <ChatComposerSection />;
    case "chat-tasks-approvals":
      return <ChatTasksApprovalsSection />;
    case "inbox":
      return <InboxSection />;
    case "global-tasks-activity":
      return <GlobalTasksActivitySection />;
    case "saved-search":
      return <SavedAndSearchSection />;
    case "assistant-knowledge":
      return <AssistantKnowledgeSection />;
    case "studio-chrome-home":
      return <StudioChromeHomeSection />;
    case "studio-mentions":
      return <StudioMentionsSection />;
    case "studio-quote-rewind":
      return <StudioQuoteRewindSection />;
    case "studio-diff-review":
      return <StudioDiffReviewSection />;
    case "custom-provider-ui":
      return <CustomProviderUiSection />;
    case "settings-cards-forms":
      return <SettingsCardsFormsSection />;
    case "device-previews":
      return <DevicePreviewsSection />;
  }
}

export function UiShowcaseCanvas({
  themeName,
  initialModuleId = null,
  initialOnlyRecent = false,
  embedded = false,
}: {
  themeName: ThemeName;
  initialModuleId?: string | null;
  initialOnlyRecent?: boolean;
  embedded?: boolean;
}) {
  const [focusedModuleId, setFocusedModuleId] = useState<string | null>(initialModuleId);
  const [onlyRecent, setOnlyRecent] = useState<boolean>(initialOnlyRecent);
  const scrollRef = useRef<ScrollView | null>(null);
  const suppressNextScrollRef = useRef(false);
  const lastPostedScrollRef = useRef(-1);

  useEffect(() => {
    setFocusedModuleId(initialModuleId);
  }, [initialModuleId]);

  useEffect(() => {
    setOnlyRecent(initialOnlyRecent);
  }, [initialOnlyRecent]);

  useEffect(() => {
    if (!embedded || !isWeb || typeof window === "undefined") {
      return;
    }

    const postToParent = (msg: UiShowcaseEmbedToParentMessage) => {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(msg, window.location.origin);
      }
    };

    const handleMessage = (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as UiShowcaseParentToEmbedMessage | null;
      if (!data || typeof data !== "object" || data.source !== UI_SHOWCASE_MESSAGE_SOURCE) {
        return;
      }
      if (data.type === "select-state") {
        setFocusedModuleId(data.moduleId);
        setOnlyRecent(data.onlyRecent);
        scrollRef.current?.scrollTo({ y: 0, animated: false });
        return;
      }
      if (data.type === "scroll-to-module") {
        const targetEl = document.getElementById(`showcase-section-${data.moduleId}`);
        if (targetEl) {
          suppressNextScrollRef.current = true;
          targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
          window.setTimeout(() => {
            suppressNextScrollRef.current = false;
          }, 400);
        }
        return;
      }
      if (data.type === "sync-scroll") {
        suppressNextScrollRef.current = true;
        scrollRef.current?.scrollTo({ y: data.scrollTop, animated: false });
        window.requestAnimationFrame(() => {
          suppressNextScrollRef.current = false;
        });
      }
    };

    window.addEventListener("message", handleMessage);
    postToParent({ source: UI_SHOWCASE_MESSAGE_SOURCE, type: "ready", theme: themeName });

    return () => {
      window.removeEventListener("message", handleMessage);
    };
  }, [embedded, themeName]);

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!embedded || !isWeb || typeof window === "undefined") return;
      if (suppressNextScrollRef.current) return;
      const y = Math.round(event.nativeEvent.contentOffset.y);
      if (Math.abs(y - lastPostedScrollRef.current) < 4) return;
      lastPostedScrollRef.current = y;
      if (window.parent && window.parent !== window) {
        const msg: UiShowcaseEmbedToParentMessage = {
          source: UI_SHOWCASE_MESSAGE_SOURCE,
          type: "scroll",
          theme: themeName,
          scrollTop: y,
        };
        window.parent.postMessage(msg, window.location.origin);
      }
    },
    [embedded, themeName],
  );

  const visibleModules = useMemo<readonly ShowcaseModuleMeta[]>(() => {
    let list = SHOWCASE_MODULES;
    if (onlyRecent) {
      list = list.filter((m) => Boolean(m.recentChange));
    }
    if (focusedModuleId) {
      const exact = list.filter((m) => m.id === focusedModuleId);
      if (exact.length > 0) return exact;
    }
    return list;
  }, [focusedModuleId, onlyRecent]);

  const grouped = useMemo(() => {
    return SHOWCASE_GROUPS.map((group) => ({
      group,
      modules: visibleModules.filter((m) => m.group === group.id),
    })).filter((entry) => entry.modules.length > 0);
  }, [visibleModules]);

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.root}
      contentContainerStyle={styles.content}
      onScroll={handleScroll}
      scrollEventThrottle={32}
      keyboardShouldPersistTaps="handled"
      testID={`ui-showcase-canvas-${themeName}`}
    >
      {grouped.map(({ group, modules }) => (
        <View key={group.id} style={styles.groupBlock}>
          {!focusedModuleId ? (
            <View style={styles.groupHeader}>
              <Text style={styles.groupTitle}>{group.title}</Text>
              <Text style={styles.groupSubtitle}>{group.subtitle}</Text>
            </View>
          ) : null}
          {modules.map((meta) => (
            <ShowcaseSectionFrame key={meta.id} meta={meta}>
              <ShowcaseModuleBoundary moduleId={meta.id}>
                {renderModuleContent(meta.id, themeName)}
              </ShowcaseModuleBoundary>
            </ShowcaseSectionFrame>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
  content: {
    padding: theme.spacing[4],
    gap: theme.spacing[6],
    paddingBottom: theme.spacing[12],
  },
  groupBlock: {
    gap: theme.spacing[4],
  },
  groupHeader: {
    gap: 2,
    paddingBottom: theme.spacing[1],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  groupTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.foreground,
  },
  groupSubtitle: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  errorBox: {
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.destructive,
    backgroundColor: theme.colors.surface2,
    gap: 4,
  },
  errorTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.destructive,
  },
  errorBody: {
    fontFamily: theme.fontFamily.mono,
    fontSize: 12,
    color: theme.colors.foreground,
  },
}));
